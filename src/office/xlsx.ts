import { Package, all, attr, kid, kids, parseXml, rel } from './ooxml'
import { parseChart, type Chart } from './chart'
import { Unsupported, evaluate, type Value } from './formula'

export interface Cell { v: string; f?: string; num?: number; fmt?: string }
export interface Sheet { name: string; path: string; cells: Map<string, Cell>; rows: number; cols: number; widths: number[]; merges: string[]; charts: Chart[] }
/** Modifications par feuille : adresse → saisie (« =… » pour une formule, vide pour effacer). */
export type Edits = Record<string, Record<string, string>>

export const colName = (i: number): string => (i >= 26 ? colName(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26))
export const colIndex = (s: string) => [...s].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1
export const splitRef = (ref: string) => { const m = /^([A-Z]+)(\d+)$/.exec(ref)!; return { c: colIndex(m[1]), r: +m[2] - 1 } }

/** Décale les références relatives d'une formule (formules partagées d'Excel). */
export function shiftFormula(f: string, dr: number, dc: number) {
  // Les textes entre guillemets et les noms de feuilles entre apostrophes sont laissés intacts.
  return f.split(/("(?:[^"]|"")*"|'(?:[^']|'')*')/).map((part, i) => (i % 2 ? part
    : part.replace(/(?<![A-Za-z0-9_.])(\$?)([A-Z]{1,3})(\$?)(\d+)(?![A-Za-z0-9_(!])/g, (_, ac, c, ar, r) =>
      `${ac}${ac ? c : colName(colIndex(c) + dc)}${ar}${ar ? r : +r + dr}`))).join('')
}

function format(raw: number, code: string) {
  const clean = code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '')
  if (/[dy]|m{3}/i.test(clean)) {
    const d = new Date(Math.round((raw - 25569) * 86400000))
    return d.toLocaleDateString('fr-FR', { timeZone: 'UTC' })
  }
  const dec = /\.(0+)/.exec(clean)?.[1].length
  if (clean.includes('%')) return `${(raw * 100).toFixed(dec ?? 0)} %`
  if (dec !== undefined) return raw.toFixed(dec)
  return String(+raw.toPrecision(12))
}

const BUILTIN: Record<number, string> = { 1: '0', 2: '0.00', 3: '0', 4: '0.00', 9: '0%', 10: '0.00%', 14: 'dd/mm/yyyy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 22: 'dd/mm/yyyy' }

export async function readXlsx(data: ArrayBuffer): Promise<Sheet[]> {
  const pkg = await Package.open(data)
  const book = await pkg.xml('xl/workbook.xml')
  if (!all(book, 'sheet').length) throw new Error('Ce fichier n’est pas un classeur XLSX.')
  const rels = await pkg.rels('xl/workbook.xml')
  const shared = all(await pkg.xml('xl/sharedStrings.xml'), 'si').map((si) =>
    all(si, 't').filter((t) => t.parentElement!.localName !== 'rPh').map((t) => t.textContent).join(''))
  const styles = await pkg.xml('xl/styles.xml')
  const codes = new Map(all(styles, 'numFmt').map((n) => [+attr(n, 'numFmtId')!, attr(n, 'formatCode')!]))
  const xfs = kids(all(styles, 'cellXfs')[0], 'xf').map((x) => { const id = +(attr(x, 'numFmtId') ?? 0); return codes.get(id) ?? BUILTIN[id] ?? '' })

  const sheets: Sheet[] = []
  for (const s of all(book, 'sheet')) {
    const path = rels.get(rel(s)!)!.path
    const doc = await pkg.xml(path)
    const cells = new Map<string, Cell>()
    const masters = new Map<string, { f: string; r: number; c: number }>()
    let rows = 0, cols = 0
    for (const c of all(doc, 'c')) {
      const ref = attr(c, 'r')
      if (!ref) continue
      const at = splitRef(ref), t = attr(c, 't'), raw = kid(c, 'v')?.textContent ?? '', fe = kid(c, 'f')
      let f = fe?.textContent || undefined
      if (fe && attr(fe, 't') === 'shared') {
        const si = attr(fe, 'si')!
        if (f) masters.set(si, { f, ...at })
        else { const m = masters.get(si); if (m) f = shiftFormula(m.f, at.r - m.r, at.c - m.c) }
      }
      let v = raw, num: number | undefined
      const fmt = xfs[+(attr(c, 's') ?? 0)] ?? ''
      if (t === 's') v = shared[+raw] ?? ''
      else if (t === 'inlineStr') v = all(c, 't').map((x) => x.textContent).join('')
      else if (t === 'b') v = raw === '1' ? 'VRAI' : 'FAUX'
      else if (raw !== '' && (!t || t === 'n')) { num = +raw; v = format(num, fmt) }
      if (v === '' && !f) continue
      cells.set(ref, { v, f, num, fmt })
      rows = Math.max(rows, at.r + 1); cols = Math.max(cols, at.c + 1)
    }
    const widths: number[] = []
    for (const col of all(doc, 'col'))
      for (let i = +attr(col, 'min')!; i <= Math.min(+attr(col, 'max')!, 200); i++) widths[i - 1] = Math.round(+attr(col, 'width')! * 7 + 5)
    const charts: Chart[] = []
    for (const r of (await pkg.rels(path)).values()) {
      if (r.type !== 'drawing') continue
      for (const d of (await pkg.rels(r.path)).values()) {
        if (d.type !== 'chart') continue
        const chart = parseChart(await pkg.xml(d.path))
        if (chart) charts.push(chart)
      }
    }
    sheets.push({ name: attr(s, 'name')!, path, cells, rows, cols, widths, merges: all(doc, 'mergeCell').map((m) => attr(m, 'ref')!), charts })
  }
  return sheets
}

/** Applique les modifications, puis recalcule les formules : aucun ancien résultat ne reste affiché. */
export function applyEdits(sheets: Sheet[], edits: Edits): Sheet[] {
  if (!Object.values(edits).some((e) => Object.keys(e).length)) return sheets
  const next = sheets.map((s) => {
    const cells = new Map(s.cells)
    let { rows, cols } = s
    for (const [ref, input] of Object.entries(edits[s.name] ?? {})) {
      const at = splitRef(ref), fmt = cells.get(ref)?.fmt
      rows = Math.max(rows, at.r + 1); cols = Math.max(cols, at.c + 1)
      if (input === '') cells.delete(ref)
      else if (input.startsWith('=')) cells.set(ref, { v: '', f: input.slice(1), fmt })
      else { const num = asNumber(input); cells.set(ref, { v: input, num, fmt }) }
    }
    return { ...s, cells, rows, cols }
  })

  const done = new Map<string, Value | null | Unsupported>()
  const busy = new Set<string>()
  const value = (s: Sheet, ref: string): Value | null => {
    const cell = s.cells.get(ref)
    if (!cell) return null
    if (!cell.f) return cell.num ?? (cell.v === 'VRAI' ? true : cell.v === 'FAUX' ? false : cell.v)
    const key = s.name + '!' + ref
    if (!done.has(key)) {
      if (busy.has(key) || busy.size > 2000) throw new Unsupported('référence circulaire')
      busy.add(key)
      try {
        done.set(key, evaluate(cell.f, (name, c, r) => {
          const target = name === undefined ? s : next.find((x) => x.name === name)
          if (!target) throw new Unsupported('feuille inconnue')
          return value(target, colName(c) + (r + 1))
        }))
      } catch (e) {
        done.set(key, e as Unsupported)
      } finally {
        busy.delete(key)
      }
    }
    const v = done.get(key)!
    if (v instanceof Error) throw v
    return v
  }
  return next.map((s) => {
    const cells = new Map(s.cells)
    for (const [ref, cell] of s.cells) {
      if (!cell.f) continue
      try {
        const v = value(s, ref)
        cells.set(ref, typeof v === 'number' ? { ...cell, num: v, v: format(v, cell.fmt ?? '') } : { ...cell, num: undefined, v: typeof v === 'boolean' ? (v ? 'VRAI' : 'FAUX') : String(v) })
      } catch {
        cells.set(ref, { ...cell, num: undefined, v: '' }) // non calculable ici : la formule est montrée
      }
    }
    return { ...s, cells }
  })
}

export const asNumber = (s: string) => {
  const t = s.trim().replace(',', '.')
  return /^-?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?$/i.test(t) ? +t : undefined
}

/** Réécrit uniquement les cellules modifiées ; tout le reste du classeur est recopié tel quel. */
export async function writeXlsx(data: ArrayBuffer, edits: Edits): Promise<Uint8Array> {
  const pkg = await Package.open(data)
  const original = await readXlsx(data)
  const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
  const serialize = (d: Document) => new XMLSerializer().serializeToString(d)
  let changed = false
  for (const sheet of original) {
    const mine = edits[sheet.name]
    if (!mine || !Object.keys(mine).length) continue
    changed = true
    const doc = await pkg.xml(sheet.path)
    const make = (name: string) => doc.createElementNS(NS, name)
    const cellsByRef = new Map(all(doc, 'c').map((c) => [attr(c, 'r')!, c]))
    // Si la cellule « modèle » d'une formule partagée change, les autres reçoivent leur formule en clair.
    const broken = new Set([...cellsByRef].filter(([ref]) => ref in mine).map(([, c]) => kid(c, 'f'))
      .filter((f) => f && attr(f, 't') === 'shared' && f.textContent).map((f) => attr(f!, 'si')!))
    for (const [ref, c] of cellsByRef) {
      const f = kid(c, 'f')
      if (!f || attr(f, 't') !== 'shared' || !broken.has(attr(f, 'si')!)) continue
      f.textContent = sheet.cells.get(ref)?.f ?? ''
      for (const a of ['t', 'si', 'ref']) f.removeAttribute(a)
    }
    const data_ = all(doc, 'sheetData')[0]
    for (const [ref, input] of Object.entries(mine)) {
      const at = splitRef(ref)
      let row = kids(data_, 'row').find((r) => +attr(r, 'r')! === at.r + 1)
      if (!row) {
        row = make('row'); row.setAttribute('r', String(at.r + 1))
        data_.insertBefore(row, kids(data_, 'row').find((r) => +attr(r, 'r')! > at.r + 1) ?? null)
      }
      row.removeAttribute('spans')
      let cell = kids(row, 'c').find((c) => attr(c, 'r') === ref)
      if (!cell) {
        cell = make('c'); cell.setAttribute('r', ref)
        row.insertBefore(cell, kids(row, 'c').find((c) => splitRef(attr(c, 'r')!).c > at.c) ?? null)
      }
      cell.replaceChildren(); cell.removeAttribute('t') // le style (attribut s) est conservé
      if (input === '') continue
      const num = asNumber(input)
      if (input.startsWith('=')) { const f = make('f'); f.textContent = input.slice(1); cell.append(f) }
      else if (num !== undefined) { const v = make('v'); v.textContent = String(num); cell.append(v) }
      else {
        cell.setAttribute('t', 'inlineStr')
        const is = make('is'), t = make('t'); t.textContent = input; t.setAttribute('xml:space', 'preserve'); is.append(t); cell.append(is)
      }
    }
    pkg.zip.file(sheet.path, serialize(doc))
  }
  if (changed) {
    // Excel recalcule tout à l'ouverture.
    const book = await pkg.text('xl/workbook.xml')
    const calc = /<(\w+:)?calcPr\b([^>]*?)\/>/
    pkg.zip.file('xl/workbook.xml', calc.test(book)
      ? book.replace(calc, (_, p = '', a) => `<${p}calcPr${a.replace(/\s*fullCalcOnLoad="[^"]*"/, '')} fullCalcOnLoad="1"/>`)
      : book.replace(/<\/(\w+:)?sheets>(\s*<(\w+:)?definedNames[\s\S]*?definedNames>)?/, (m, p = '') => `${m}<${p}calcPr fullCalcOnLoad="1"/>`))
    if (pkg.zip.file('xl/calcChain.xml')) {
      pkg.zip.remove('xl/calcChain.xml')
      for (const f of ['[Content_Types].xml', 'xl/_rels/workbook.xml.rels'])
        pkg.zip.file(f, (await pkg.text(f)).replace(/<(Override|Relationship)\b[^>]*calcChain[^>]*\/>/g, ''))
    }
    for (const sheet of original) parseXml(await pkg.text(sheet.path)) // contrôle de lisibilité
  }
  return pkg.zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
}

export function toCsv(sheet: Sheet, sep = ';') {
  const lines = []
  for (let r = 0; r < sheet.rows; r++) {
    const row = []
    for (let c = 0; c < sheet.cols; c++) {
      const cell = sheet.cells.get(colName(c) + (r + 1))
      // Une formule sans valeur calculée est écrite telle quelle.
      let v = cell ? (cell.v === '' && cell.f ? '=' + cell.f : cell.v) : ''
      // Empêche un tableur d'exécuter un texte comme formule.
      if (!cell?.f && cell?.num === undefined && /^[=+@\t\r]/.test(v)) v = "'" + v
      row.push(/["\r\n]/.test(v) || v.includes(sep) ? `"${v.replace(/"/g, '""')}"` : v)
    }
    lines.push(row.join(sep))
  }
  return '\uFEFF' + lines.join('\r\n')
}

export function readCsv(text: string): Sheet {
  text = text.replace(/^\uFEFF/, '')
  const first = text.split('\n')[0]
  const sep = [';', '\t', ','].sort((a, b) => first.split(b).length - first.split(a).length)[0]
  const cells = new Map<string, Cell>()
  let r = 0, c = 0, cols = 0, cur = '', quoted = false
  const push = () => {
    if (cur !== '') cells.set(colName(c) + (r + 1), { v: cur, num: asNumber(cur) })
    cols = Math.max(cols, c + 1); cur = ''; c++
  }
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++ } else quoted = false } else cur += ch }
    else if (ch === '"' && cur === '') quoted = true
    else if (ch === sep) push()
    else if (ch === '\n') { push(); r++; c = 0 }
    else if (ch !== '\r') cur += ch
  }
  if (cur !== '' || c) { push(); r++ }
  return { name: 'CSV', path: '', cells, rows: r, cols, widths: [], merges: [], charts: [] }
}
