export type Pt = [x: number, y: number, pressure: number]
export type PenTool = 'ball' | 'fountain' | 'pencil' | 'highlighter'
export type ShapeKind = 'line' | 'rect' | 'ellipse' | 'polygon' | 'curve'

/** Post-it : on écrit dessus au stylet (les traits restent au-dessus) ou au clavier. */
export interface NoteElement { id: string; type: 'note'; color: string; size: number; x: number; y: number; w: number; h: number; text: string }
export const NOTE_COLORS: [string, string][] = [['#fef08a', 'jaune'], ['#fbcfe8', 'rose'], ['#bbf7d0', 'vert'], ['#bfdbfe', 'bleu'], ['#fed7aa', 'orange'], ['#e9d5ff', 'violet']]
export const BOOKMARK_COLORS: [string, string][] = [['#dc2626', 'rouge'], ['#2563eb', 'bleu'], ['#16a34a', 'vert'], ['#eab308', 'jaune'], ['#7c3aed', 'violet']]
export type Element =
  | NoteElement
  | { id: string; type: 'stroke'; tool: PenTool; color: string; size: number; pts: Pt[] }
  | { id: string; type: 'shape'; kind: ShapeKind; color: string; size: number; pts: [number, number][] }
  | { id: string; type: 'text'; color: string; size: number; x: number; y: number; text: string; /** Cache blanc (largeur, hauteur) sous le texte, pour corriger un passage. */ cover?: [number, number] }
  | { id: string; type: 'comment'; color: string; size: number; x: number; y: number; text: string }
  | ImageElement

export interface ImageElement {
  id: string; type: 'image'; color: string; size: number
  x: number; y: number; w: number; h: number
  /** Fichier original, jamais modifié : les retouches sont des réglages. */
  asset: string
  rotate: 0 | 90 | 180 | 270
  /** Inclinaison libre en degrés, autour du centre, en plus des quarts de tour. */
  tilt?: number
  /** Part retirée de chaque côté (0 à 0,9), après rotation. */
  crop: { l: number; t: number; r: number; b: number }
  brightness: number
}

export const TEMPLATES = {
  blank: 'Page blanche',
  lined: 'Lignée',
  grid: 'Quadrillée 5 mm',
  dots: 'À points',
  millimetre: 'Papier millimétré',
  large: 'Grands carreaux',
  technical: 'Dessin technique',
  axes: 'Axes cartésiens',
  circuit: 'Schémas électriques',
  math: 'Calculs mathématiques',
} as const
export type Template = keyof typeof TEMPLATES

/** Dimensions et marges en millimètres. */
export interface Paper {
  template: Template
  width: number
  height: number
  margin: number
  color: string
  lineColor: string
}

export interface Folder { id: string; name: string; parentId: string | null; updatedAt: number }
export interface Notebook {
  id: string; name: string; folderId: string | null; favorite: boolean
  pageIds: string[]; updatedAt: number
  /** Date de mise à la corbeille ; le cahier y reste jusqu'à sa suppression définitive. */
  deletedAt?: number
  /** Place choisie à la main sur « Mes notes ». */
  order?: number
}
export interface Page {
  id: string; notebookId: string; title: string; favorite: boolean
  paper: Paper; elements: Element[]; updatedAt: number
  /** Enregistrements audio faits sur cette page. */
  audio?: Recording[]
  /** Marque-page posé sur la page. */
  bookmark?: { color: string; label: string }
  /** Page issue d'un PDF : le document d'origine sert de fond. */
  pdf?: { asset: string; index: number; text: string }
  /** Page issue de Word ou PowerPoint : image de la page (mm) et fichier d'origine. */
  bg?: { asset: string; source: string; name: string; width: number; height: number; text: string; notes?: string }
  /** Place du document sur la feuille après un changement d'orientation (unités de la feuille). */
  frame?: { turn: 0 | 90 | 180 | 270; x: number; y: number; w: number; h: number }
  /** Page affichant un classeur Excel ou CSV. */
  sheet?: SheetData
  /** Fichier d'origine gardé avec la page (texte, son, format non affichable…). */
  file?: { asset: string; name: string; size: number }
}
export interface Recording { id: string; asset: string; name: string; seconds: number; at: number }
export interface SheetData {
  source: string; name: string; text: string
  edits: Record<string, Record<string, string>>
  comments: Record<string, Record<string, string>>
}
export interface Library { folders: Folder[]; notebooks: Notebook[]; pages: Page[] }

export const MM = 96 / 25.4
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9)
export const DEFAULT_PAPER: Paper = {
  template: 'grid', width: 210, height: 297, margin: 15, color: '#ffffff', lineColor: '#9db4d0',
}

export const newPage = (notebookId: string, paper: Paper = DEFAULT_PAPER): Page => ({
  id: uid(), notebookId, title: '', favorite: false, paper: { ...paper }, elements: [], updatedAt: Date.now(),
})

/** Fusion d'une sauvegarde : rien n'est supprimé, la version la plus récente gagne. */
export function mergeById<T extends { id: string; updatedAt: number }>(current: T[], incoming: T[]): T[] {
  const map = new Map(current.map((x) => [x.id, x]))
  for (const x of incoming) {
    const old = map.get(x.id)
    if (!old || x.updatedAt > old.updatedAt) map.set(x.id, x)
  }
  return [...map.values()]
}

export function mergeLibrary(a: Library, b: Library): Library {
  const pages = mergeById(a.pages, b.pages)
  const notebooks = mergeById(a.notebooks, b.notebooks).map((n) => {
    // Une page présente dans l'une des deux versions ne doit jamais devenir orpheline.
    const ids = new Set(n.pageIds)
    for (const p of pages) if (p.notebookId === n.id) ids.add(p.id)
    return { ...n, pageIds: [...ids].filter((id) => pages.some((p) => p.id === id && p.notebookId === n.id)) }
  })
  return { folders: mergeById(a.folders, b.folders), notebooks, pages }
}

/** Fichiers référencés par des pages : à joindre aux sauvegardes. */
export function assetIds(pages: Page[]): string[] {
  return [...new Set(pages.flatMap((p) => [
    ...(p.pdf ? [p.pdf.asset] : []),
    ...(p.bg ? [p.bg.asset, p.bg.source] : []),
    ...(p.sheet ? [p.sheet.source] : []),
    ...(p.file ? [p.file.asset] : []),
    ...(p.audio ?? []).map((r) => r.asset),
    ...p.elements.flatMap((e) => (e.type === 'image' ? [e.asset] : [])),
  ]))]
}

export function parseBackup(text: string): Library {
  const d = JSON.parse(text)
  const ok = d?.app === 'civil-notes-ai' &&
    Array.isArray(d.folders) && Array.isArray(d.notebooks) && Array.isArray(d.pages) &&
    d.pages.every((p: Page) => p?.id && p.paper && Array.isArray(p.elements)) &&
    d.notebooks.every((n: Notebook) => n?.id && Array.isArray(n.pageIds))
  if (!ok) throw new Error("Ce fichier n'est pas une sauvegarde Civil Notes AI.")
  return { folders: d.folders, notebooks: d.notebooks, pages: d.pages }
}

export const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export function search(lib: Library, query: string) {
  const q = fold(query.trim())
  if (!q) return []
  return lib.pages.flatMap((p) => {
    const nb = lib.notebooks.find((n) => n.id === p.notebookId)
    if (!nb) return []
    const texts = [...p.elements.flatMap((e) => (e.type === 'text' || e.type === 'comment' || e.type === 'note' ? [e.text] : [])), p.pdf?.text ?? '', p.bg?.text ?? '', p.bg?.notes ?? '', p.sheet?.text ?? '', p.bookmark?.label ?? '',
      ...[p.sheet?.edits, p.sheet?.comments].flatMap((m) => Object.values(m ?? {}).flatMap((x) => Object.values(x)))]
    const hit = [p.title, nb.name, ...texts].find((s) => fold(s).includes(q))
    if (hit === undefined) return []
    const at = Math.max(0, fold(hit).indexOf(q) - 20)
    return [{ page: p, notebook: nb, excerpt: hit.slice(at, at + 60) }]
  })
}

/** La bibliothèque telle qu'on l'utilise : sans les cahiers de la corbeille ni leurs pages. */
export function withoutTrash(lib: Library): Library {
  const gone = new Set(lib.notebooks.filter((n) => n.deletedAt).map((n) => n.id))
  return gone.size ? { ...lib, notebooks: lib.notebooks.filter((n) => !gone.has(n.id)), pages: lib.pages.filter((p) => !gone.has(p.notebookId)) } : lib
}
