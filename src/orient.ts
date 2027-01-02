/** Portrait ou paysage, page par page. Le fichier d'origine n'est jamais modifié : on change seulement sa place sur la feuille. */
import { bounds, transform } from './geometry'
import { MM, type Element, type ImageElement, type Page } from './model'

type Frame = NonNullable<Page['frame']>
export type Orientation = 'portrait' | 'paysage'

export const orientationOf = (p: Page): Orientation => (p.paper.width > p.paper.height ? 'paysage' : 'portrait')

/** Place actuelle du document sur la feuille (toute la feuille tant qu'on n'a rien changé). */
export const frameOf = (p: Page): Frame => p.frame ?? { turn: 0, x: 0, y: 0, w: (p.bg?.width ?? p.paper.width) * MM, h: (p.bg?.height ?? p.paper.height) * MM }

const isDocument = (p: Page) => !!(p.pdf || p.bg)

/**
 * Feuille en portrait ou en paysage, contenu à l'endroit : le document est ajusté à la feuille et des marges
 * apparaissent pour écrire. Les annotations suivent. Revenir à l'orientation d'avant redonne la page d'avant.
 */
export function setOrientation(page: Page, to: Orientation): Page {
  if (orientationOf(page) === to || page.paper.width === page.paper.height) return page
  const paper = { ...page.paper, width: page.paper.height, height: page.paper.width }
  const W = paper.width * MM, H = paper.height * MM
  const doc = isDocument(page) ? frameOf(page) : null
  const ink = page.elements.length ? bounds(page.elements) : null
  const boxes = [doc, ink].filter((b) => !!b)
  // Une feuille vierge dont l'écriture tient déjà ne bouge pas.
  if (!boxes.length || (!doc && ink!.x >= 0 && ink!.y >= 0 && ink!.x + ink!.w <= W && ink!.y + ink!.h <= H)) return { ...page, paper }
  const x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y))
  const w = Math.max(...boxes.map((b) => b.x + b.w)) - x, h = Math.max(...boxes.map((b) => b.y + b.h)) - y
  const k = doc ? Math.min(W / w, H / h) : Math.min(1, W / w, H / h)
  const dx = (W - w * k) / 2 - x * k, dy = (H - h * k) / 2 - y * k
  return {
    ...page, paper,
    elements: page.elements.map((e) => transform(e, dx, dy, k)),
    ...(doc ? { frame: { turn: doc.turn, x: doc.x * k + dx, y: doc.y * k + dy, w: doc.w * k, h: doc.h * k } } : {}),
  }
}

/** Une image tourne d'un quart de tour vers la droite autour de son centre. */
export function turnImage(e: ImageElement): ImageElement {
  const { l, t, r, b } = e.crop
  return { ...e, x: e.x + (e.w - e.h) / 2, y: e.y + (e.h - e.w) / 2, w: e.h, h: e.w, rotate: ((e.rotate + 90) % 360) as ImageElement['rotate'], crop: { l: b, t: l, r: t, b: r } }
}

/** Même chose, en gardant l'image entière sur la feuille (`W`, `H`). */
export function turnImageOnSheet(e: ImageElement, quarters: number, W: number, H: number): ImageElement {
  let out = e
  for (let i = 0; i < quarters; i++) out = turnImage(out)
  const k = Math.min(1, W / out.w, H / out.h), w = out.w * k, h = out.h * k
  const inside = (v: number, max: number) => Math.max(0, Math.min(v, max))
  return { ...out, w, h, x: inside(out.x + (out.w - w) / 2, W - w), y: inside(out.y + (out.h - h) / 2, H - h) }
}

/** Quart de tour vers la droite : le point (x, y) d'une feuille de hauteur H arrive en (H - y, x). */
function turnElement(e: Element, H: number): Element {
  if (e.type === 'stroke') return { ...e, pts: e.pts.map(([x, y, p]) => [H - y, x, p]) }
  if (e.type === 'shape') return { ...e, pts: e.pts.map(([x, y]) => [H - y, x]) }
  if (e.type === 'text' && e.cover) return { ...e, x: H - (e.y + e.cover[1]), y: e.x, cover: [e.cover[1], e.cover[0]] }
  const b = bounds([e])!, cx = b.x + b.w / 2, cy = b.y + b.h / 2
  if (e.type === 'image') return { ...turnImage(e), x: H - cy - e.h / 2, y: cx - e.w / 2 }
  // Texte, note et commentaire restent lisibles : seul leur emplacement tourne.
  return transform(e, H - cy - cx, cx - cy)
}

/** Toute la page tourne d'un quart de tour, document et annotations ensemble. */
export function turnPage(page: Page): Page {
  const H = page.paper.height * MM
  const f = isDocument(page) ? frameOf(page) : null
  return {
    ...page,
    paper: { ...page.paper, width: page.paper.height, height: page.paper.width },
    elements: page.elements.map((e) => turnElement(e, H)),
    ...(f ? { frame: { turn: ((f.turn + 90) % 360) as Frame['turn'], x: H - (f.y + f.h), y: f.x, w: f.h, h: f.w } } : {}),
  }
}

/** Le document ne remplit pas la feuille : elle avait été changée sans le tourner (version 0.58). */
function hasMargins(p: Page) {
  const f = p.frame
  return !!f && (f.w < p.paper.width * MM - 1 || f.h < p.paper.height * MM - 1)
}

/** Met la page d'un document en portrait ou en paysage en la tournant, contenu et annotations ensemble. */
export function orientDocument(page: Page, to: Orientation): Page {
  const full = hasMargins(page) ? setOrientation(page, orientationOf(page) === 'portrait' ? 'paysage' : 'portrait') : page
  if (orientationOf(full) === to || full.paper.width === full.paper.height) return full
  // Une page déjà tournée à droite revient d'où elle vient.
  return full.frame?.turn === 90 ? turnPage(turnPage(turnPage(full))) : turnPage(full)
}

/** Une image importée seule est le fond de sa page : on peut la décoller pour la déplacer. */
export const liftable = (p: Page) => !!p.bg && /\.(jpe?g|png|webp|gif|bmp|avif|svg)$/i.test(p.bg.name)

/** Le fond devient une image posée sur la feuille, un peu réduite pour avoir la place de la bouger ; les traits restent dessus. */
export function lift(p: Page, id: string): Page {
  const f = frameOf(p), k = 0.85
  const image: ImageElement = { id, type: 'image', color: '', size: 0, asset: p.bg!.asset, x: f.x + (f.w * (1 - k)) / 2, y: f.y + (f.h * (1 - k)) / 2, w: f.w * k, h: f.h * k, rotate: f.turn, crop: { l: 0, t: 0, r: 0, b: 0 }, brightness: 1 }
  return { ...p, bg: undefined, frame: undefined, elements: [image, ...p.elements] }
}
