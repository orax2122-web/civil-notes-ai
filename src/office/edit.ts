/**
 * Modifier le texte d'un fichier Word ou PowerPoint sans le reconstruire : seuls les caractères changés
 * sont réécrits, le reste du fichier (mise en forme, images, tableaux) reste tel quel.
 */
import { all, Package } from './ooxml'

export interface Passage { id: number; group: string; text: string }
export type Kind = 'docx' | 'pptx'

/** Répartit le nouveau texte dans les morceaux d'origine : un mot en gras qui n'a pas changé le reste. */
export function spread(parts: string[], next: string): string[] {
  const old = parts.join('')
  if (old === next) return parts
  let head = 0, tail = 0
  while (head < old.length && old[head] === next[head]) head++
  while (tail < Math.min(old.length, next.length) - head && old[old.length - 1 - tail] === next[next.length - 1 - tail]) tail++
  const end = old.length - tail, added = next.slice(head, next.length - tail)
  let at = 0, placed = false
  return parts.map((part, i) => {
    const from = at, to = (at += part.length)
    let insert = ''
    // Un remplacement prend le style du texte remplacé ; un ajout, celui de ce qui le précède.
    const here = end > head ? head >= from && head < to : (head > from && head <= to) || (head === 0 && part.length > 0)
    if (!placed && (here || i === parts.length - 1)) { insert = added; placed = true }
    return part.slice(0, Math.max(0, Math.min(part.length, head - from))) + insert + part.slice(Math.max(0, Math.min(part.length, end - from)))
  })
}

async function paths(pkg: Package, kind: Kind): Promise<[string, string][]> {
  if (kind === 'docx') {
    const names = Object.keys(pkg.zip.files)
    const extra = (re: RegExp, label: string): [string, string][] => names.filter((n) => re.test(n)).sort().map((n) => [n, label])
    return [['word/document.xml', 'Document'], ...extra(/^word\/header\d*\.xml$/, 'En-tête'), ...extra(/^word\/footer\d*\.xml$/, 'Pied de page'), ...extra(/^word\/footnotes\.xml$/, 'Notes de bas de page')]
  }
  const rels = await pkg.rels('ppt/presentation.xml')
  const ids = all(await pkg.xml('ppt/presentation.xml'), 'sldId')
  return ids.map((el, i) => [rels.get(el.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')!)!.path, `Diapositive ${i + 1}`])
}

/** Les suites de texte d'un paragraphe ; une tabulation ou un retour à la ligne les sépare. */
function segments(doc: Document): Element[][] {
  const out: Element[][] = [], current = new Map<Element, Element[]>()
  for (const el of Array.from(doc.getElementsByTagName('*'))) {
    const name = el.localName
    if (name !== 't' && name !== 'tab' && name !== 'br' && name !== 'cr') continue
    let p = el.parentElement
    while (p && p.localName !== 'p') p = p.parentElement
    // « w:tab » dans les réglages du paragraphe n'est pas une tabulation tapée.
    if (!p || el.parentElement?.localName === 'tabs') continue
    if (name !== 't') { current.delete(p); continue }
    let list = current.get(p)
    if (!list) { current.set(p, (list = [])); out.push(list) }
    list.push(el)
  }
  return out
}
/** Word écrit certains cadres deux fois ; la copie de secours suit l'original sans être affichée. */
const isCopy = (el: Element) => { for (let p = el.parentElement; p; p = p.parentElement) if (p.localName === 'Fallback') return true; return false }
const textOf = (seg: Element[]) => seg.map((t) => t.textContent ?? '').join('')

export async function readPassages(data: ArrayBuffer, kind: Kind): Promise<Passage[]> {
  const pkg = await Package.open(data), out: Passage[] = []
  let id = 0
  for (const [path, group] of await paths(pkg, kind))
    for (const seg of segments(await pkg.xml(path))) {
      if (!isCopy(seg[0]) && textOf(seg).trim()) out.push({ id, group, text: textOf(seg) })
      id++
    }
  return out
}

export async function writePassages(data: ArrayBuffer, kind: Kind, edits: Map<number, string>): Promise<Uint8Array> {
  const pkg = await Package.open(data)
  let id = 0
  for (const [path] of await paths(pkg, kind)) {
    const doc = await pkg.xml(path), list = segments(doc)
    const changed = new Map<string, string>()
    let touched = false
    const apply = (seg: Element[], value: string) => {
      spread(seg.map((t) => t.textContent ?? ''), value).forEach((part, i) => {
        seg[i].textContent = part
        if (kind === 'docx' && part !== part.trim()) seg[i].setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve')
      })
      touched = true
    }
    for (const seg of list) {
      const value = edits.get(id++)
      if (value === undefined || value === textOf(seg)) continue
      changed.set(textOf(seg), value)
      apply(seg, value)
    }
    for (const seg of list) if (isCopy(seg[0]) && changed.has(textOf(seg))) apply(seg, changed.get(textOf(seg))!)
    if (!touched) continue
    const xml = new XMLSerializer().serializeToString(doc)
    pkg.zip.file(path, xml.startsWith('<?xml') ? xml : `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${xml}`)
  }
  return pkg.zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
}
