import JSZip from 'jszip'

export const parseXml = (s: string) => new DOMParser().parseFromString(s, 'application/xml')

/** Enfants directs portant ce nom local (les préfixes d'espace de noms varient). */
export const kids = (el: Element | Document | null | undefined, name?: string): Element[] =>
  el ? Array.from(el.children).filter((c) => !name || c.localName === name) : []
export const kid = (el: Element | Document | null | undefined, ...path: string[]): Element | undefined =>
  path.reduce<any>((e, n) => kids(e, n)[0], el)
export const all = (el: Element | Document | null | undefined, name: string): Element[] =>
  el ? Array.from(el.getElementsByTagNameNS('*', name)) : []
export const attr = (el: Element | null | undefined, name: string) => el?.getAttribute(name) ?? undefined
/** Identifiant de relation (r:id, r:embed…). */
export const rel = (el: Element | null | undefined, name = 'id') =>
  el?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', name) || undefined

export function resolve(from: string, target: string) {
  if (target.startsWith('/')) return target.slice(1)
  const parts = from.split('/').slice(0, -1)
  for (const s of target.split('/')) s === '..' ? parts.pop() : s !== '.' && parts.push(s)
  return parts.join('/')
}

export class Package {
  private constructor(public zip: JSZip) {}
  static async open(data: ArrayBuffer) {
    try { return new Package(await JSZip.loadAsync(data)) }
    catch { throw new Error('Fichier illisible, protégé par mot de passe, ou d’un ancien format.') }
  }
  async text(path: string) { return (await this.zip.file(path)?.async('string')) ?? '' }
  async xml(path: string) { return parseXml(await this.text(path)) }
  async rels(path: string) {
    const i = path.lastIndexOf('/')
    const doc = await this.xml(`${path.slice(0, i + 1)}_rels/${path.slice(i + 1)}.rels`)
    return new Map(all(doc, 'Relationship').map((r) => [attr(r, 'Id')!, {
      type: attr(r, 'Type')!.split('/').pop()!,
      path: attr(r, 'TargetMode') === 'External' ? '' : resolve(path, attr(r, 'Target')!),
    }]))
  }
}
