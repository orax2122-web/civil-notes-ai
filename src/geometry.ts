import { type Element, type Pt } from './model'

export type XY = [number, number]
export const dist = (a: XY | Pt, b: XY | Pt) => Math.hypot(a[0] - b[0], a[1] - b[1])

export function segDist(p: XY, a: XY, b: XY) {
  const dx = b[0] - a[0], dy = b[1] - a[1]
  const l = dx * dx + dy * dy
  const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)
}

export function inPolygon(p: XY, poly: XY[]) {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j]
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** Contour d'un élément sous forme de points (pour la sélection et la gomme). */
export function outline(e: Element): XY[] {
  if (e.type === 'stroke') return e.pts.map((p) => [p[0], p[1]])
  if (e.type === 'image' && e.tilt) {
    const cx = e.x + e.w / 2, cy = e.y + e.h / 2, a = (e.tilt * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a)
    return [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(([i, j]) => [cx + (i * e.w * cos - j * e.h * sin) / 2, cy + (i * e.w * sin + j * e.h * cos) / 2] as XY)
  }
  if (e.type === 'image' || e.type === 'note') return [[e.x, e.y], [e.x + e.w, e.y], [e.x + e.w, e.y + e.h], [e.x, e.y + e.h], [e.x, e.y]]
  if (e.type === 'comment') return [[e.x, e.y], [e.x + e.size, e.y], [e.x + e.size, e.y + e.size], [e.x, e.y + e.size], [e.x, e.y]]
  if (e.type === 'text') {
    const b = bounds([e])!
    return [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h], [b.x, b.y]]
  }
  const [a, b] = e.pts
  if (e.kind === 'line') return [a, b]
  if (e.kind === 'curve') return e.pts
  if (e.kind === 'rect') return [a, [b[0], a[1]], b, [a[0], b[1]], a]
  if (e.kind === 'polygon') return [...e.pts, e.pts[0]]
  const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2, rx = Math.abs(b[0] - a[0]) / 2, ry = Math.abs(b[1] - a[1]) / 2
  return Array.from({ length: 49 }, (_, i) => {
    const t = (i / 48) * Math.PI * 2
    return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)] as XY
  })
}

export function bounds(els: Element[]) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  const add = (x: number, y: number) => {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y)
  }
  for (const e of els) {
    if (e.type === 'text') {
      const lines = e.text.split('\n')
      add(e.x, e.y)
      if (e.cover) add(e.x + e.cover[0], e.y + e.cover[1])
      add(e.x + Math.max(...lines.map((l) => l.length)) * e.size * 0.55, e.y + lines.length * e.size * 1.3)
    } else for (const [x, y] of outline(e)) add(x, y)
  }
  return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

export function hits(e: Element, p: XY, radius: number) {
  if (e.type === 'text' || e.type === 'image' || e.type === 'comment' || e.type === 'note') {
    const b = bounds([e])!
    return p[0] >= b.x - radius && p[0] <= b.x + b.w + radius && p[1] >= b.y - radius && p[1] <= b.y + b.h + radius
  }
  const o = outline(e)
  if (o.length === 1) return dist(o[0], p) <= radius + e.size / 2
  return o.some((q, i) => i > 0 && segDist(p, o[i - 1], q) <= radius + e.size / 2)
}

export function lassoSelect(els: Element[], poly: XY[]) {
  // Un simple toucher sélectionne la photo ou le commentaire visé.
  if (poly.every((p) => dist(p, poly[0]) < 8)) {
    const top = [...els].reverse().find((e) => (e.type === 'image' || e.type === 'comment' || e.type === 'note') && hits(e, poly[0], 2))
    if (top?.type !== 'note') return top ? [top.id] : []
    // Ce qui est écrit sur un post-it le suit.
    const on = els.slice(els.indexOf(top) + 1).filter((e) => e.type !== 'image' && outline(e).every(([x, y]) => x >= top.x && x <= top.x + top.w && y >= top.y && y <= top.y + top.h))
    return [top.id, ...on.map((e) => e.id)]
  }
  if (poly.length < 3) return []
  return els.filter((e) => {
    const o = outline(e)
    return o.filter((p) => inPolygon(p, poly)).length > o.length / 2
  }).map((e) => e.id)
}

/** Translation puis mise à l'échelle autour de l'origine (ox, oy). */
export function transform(e: Element, dx: number, dy: number, k = 1, ox = 0, oy = 0): Element {
  const fx = (x: number) => ox + (x - ox) * k + dx
  const fy = (y: number) => oy + (y - oy) * k + dy
  if (e.type === 'text') return { ...e, x: fx(e.x), y: fy(e.y), size: e.size * k, ...(e.cover ? { cover: [e.cover[0] * k, e.cover[1] * k] as [number, number] } : {}) }
  if (e.type === 'comment') return { ...e, x: fx(e.x), y: fy(e.y) }
  if (e.type === 'image') return { ...e, x: fx(e.x), y: fy(e.y), w: e.w * k, h: e.h * k }
  if (e.type === 'note') return { ...e, x: fx(e.x), y: fy(e.y), w: e.w * k, h: e.h * k, size: e.size * k }
  if (e.type === 'stroke') return { ...e, size: e.size * k, pts: e.pts.map(([x, y, p]) => [fx(x), fy(y), p]) }
  return { ...e, size: e.size * k, pts: e.pts.map(([x, y]) => [fx(x), fy(y)]) }
}

function simplify(pts: XY[], eps: number): XY[] {
  if (pts.length < 3) return pts
  let max = 0, at = 0
  for (let i = 1; i < pts.length - 1; i++) {
    const d = segDist(pts[i], pts[0], pts[pts.length - 1])
    if (d > max) { max = d; at = i }
  }
  if (max <= eps) return [pts[0], pts[pts.length - 1]]
  return [...simplify(pts.slice(0, at + 1), eps).slice(0, -1), ...simplify(pts.slice(at), eps)]
}

export type Recognized = { kind: 'line' | 'rect' | 'ellipse' | 'polygon' | 'curve'; pts: XY[] }

/** `n` points régulièrement espacés : le stylet immobile en fin de trait ne fausse plus les mesures. */
function resample(pts: XY[], n: number): XY[] {
  const at = pts.reduce<number[]>((a, p, i) => (i ? [...a, a[i - 1] + dist(pts[i - 1], p)] : [0]), [])
  const total = at[at.length - 1]
  let j = 1
  return Array.from({ length: n }, (_, i) => {
    const d = (total * i) / (n - 1)
    while (j < pts.length - 1 && at[j] < d) j++
    const t = (d - at[j - 1]) / (at[j] - at[j - 1] || 1)
    return [pts[j - 1][0] + t * (pts[j][0] - pts[j - 1][0]), pts[j - 1][1] + t * (pts[j][1] - pts[j - 1][1])] as XY
  })
}

/** Ellipse ajustée selon les axes principaux ; `error` = écart radial moyen, relatif. */
function fitEllipse(p: XY[]) {
  const n = p.length, mx = p.reduce((s, q) => s + q[0], 0) / n, my = p.reduce((s, q) => s + q[1], 0) / n
  let xx = 0, yy = 0, xy = 0
  for (const [x, y] of p) { xx += (x - mx) ** 2; yy += (y - my) ** 2; xy += (x - mx) * (y - my) }
  let angle = Math.atan2(2 * xy, xx - yy) / 2
  // Presque rond : l'orientation n'a pas de sens.
  if (Math.hypot(xx - yy, 2 * xy) < 0.2 * (xx + yy)) angle = 0
  const c = Math.cos(angle), s = Math.sin(angle)
  const local = p.map(([x, y]) => [(x - mx) * c + (y - my) * s, -(x - mx) * s + (y - my) * c])
  const us = local.map((q) => q[0]), vs = local.map((q) => q[1])
  const u0 = (Math.min(...us) + Math.max(...us)) / 2, v0 = (Math.min(...vs) + Math.max(...vs)) / 2
  const rx = (Math.max(...us) - Math.min(...us)) / 2 || 1, ry = (Math.max(...vs) - Math.min(...vs)) / 2 || 1
  const error = local.reduce((sum, [u, v]) => sum + Math.abs(Math.hypot((u - u0) / rx, (v - v0) / ry) - 1), 0) / n
  return { cx: mx + u0 * c - v0 * s, cy: my + u0 * s + v0 * c, rx, ry, angle, error }
}

function asEllipse({ cx, cy, rx, ry, angle }: ReturnType<typeof fitEllipse>): Recognized {
  // L'angle est ramené près de 0 en échangeant les axes au besoin.
  let tilt = angle
  if (Math.abs(tilt) > Math.PI / 4) { tilt -= Math.sign(tilt) * (Math.PI / 2); [rx, ry] = [ry, rx] }
  if (Math.min(rx, ry) / Math.max(rx, ry) > 0.85) { rx = ry = (rx + ry) / 2; tilt = 0 } // cercle
  if (Math.abs(tilt) < 0.17) return { kind: 'ellipse', pts: [[cx - rx, cy - ry], [cx + rx, cy + ry]] }
  const c = Math.cos(tilt), s = Math.sin(tilt)
  return { kind: 'curve', pts: Array.from({ length: 65 }, (_, i) => {
    const t = (i / 64) * Math.PI * 2, u = rx * Math.cos(t), v = ry * Math.sin(t)
    return [cx + u * c - v * s, cy + u * s + v * c] as XY
  }) }
}

const turn = (a: XY, b: XY, c: XY) => {
  const d = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0])
  return Math.abs(Math.atan2(Math.sin(d), Math.cos(d)))
}

/** Retire le petit crochet laissé par le stylet à la pose ou au lever (moins de 8 % du tracé). */
function trimHooks(pts: XY[]): XY[] {
  const p = resample(pts, 100)
  let from = 0, to = p.length - 1
  for (let i = 2; i < 10; i++) if (turn(p[i - 2], p[i], p[i + 2]) > 1.4) from = i
  for (let i = 97; i > 89; i--) if (turn(p[i - 2], p[i], p[i + 2]) > 1.4) to = i
  return p.slice(from, to + 1)
}

/** Courbe libre lissée, ouverte ou fermée. Les tracés à angles vifs (écriture, zigzags) restent tels quels. */
function smoothCurve(pts: XY[], closed = false): Recognized | null {
  // Points espacés d'environ 10 px : assez fin pour suivre des vagues serrées, sans mesurer le tremblement.
  const length = pts.reduce((s, p, i) => (i ? s + dist(pts[i - 1], p) : 0), 0)
  const coarse = resample(pts, Math.max(12, Math.min(96, Math.round(length / 10))))
  for (let i = 1; i < coarse.length - 1; i++) if (turn(coarse[i - 1], coarse[i], coarse[i + 1]) > 1.25) return null
  let p = resample(pts, 96)
  for (let k = 0; k < 14; k++) {
    p = p.map((q, i) => (i === 0 || i === p.length - 1 ? q : [(p[i - 1][0] + 2 * q[0] + p[i + 1][0]) / 4, (p[i - 1][1] + 2 * q[1] + p[i + 1][1]) / 4] as XY))
  }
  return { kind: 'curve', pts: closed ? [...p, p[0]] : p }
}

/** Reconnaît droite, courbe, ellipse, rectangle ou triangle dans un tracé à main levée. */
export function recognize(raw: Pt[] | XY[]): Recognized | null {
  if (raw.length < 4) return null
  const input = trimHooks(raw.map((p) => [p[0], p[1]] as XY))
  const length = input.reduce((s, p, i) => (i ? s + dist(input[i - 1], p) : 0), 0)
  const pts = resample(input, 128)
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1])
  const min: XY = [Math.min(...xs), Math.min(...ys)], max: XY = [Math.max(...xs), Math.max(...ys)]
  const diag = dist(min, max)
  if (diag < 20) return null
  const a = pts[0], b = pts[pts.length - 1]
  const fit = fitEllipse(pts)
  // Fermé, ou presque : un cercle incomplet garde un écart radial très faible sur une grande partie du tour.
  const gap = dist(a, b)
  const closed = gap < 0.15 * length || (gap < 0.3 * length && fit.error < 0.06)
  if (!closed) {
    if (pts.every((p) => segDist(p, a, b) < 0.05 * gap)) return { kind: 'line', pts: [a, b] }
    return smoothCurve(input)
  }
  if (fit.error < 0.075) return asEllipse(fit)
  // On fait partir le contour du point le plus éloigné du centre : c'est un vrai sommet.
  const centre: XY = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2]
  let start = 0
  pts.forEach((p, i) => { if (dist(p, centre) > dist(pts[start], centre)) start = i })
  const ring = [...pts.slice(start), ...pts.slice(0, start), pts[start]]
  let far = 0
  ring.forEach((p, i) => { if (dist(p, ring[0]) > dist(ring[far], ring[0])) far = i })
  const corners = [...simplify(ring.slice(0, far + 1), 0.06 * diag).slice(0, -1), ...simplify(ring.slice(far), 0.06 * diag).slice(0, -1)]
  if (corners.length === 3) return { kind: 'polygon', pts: corners }
  if (corners.length === 4) {
    const straight = corners.every((p, i) => {
      const q = corners[(i + 1) % 4]
      const angle = Math.abs(Math.atan2(q[1] - p[1], q[0] - p[0])) % (Math.PI / 2)
      return Math.min(angle, Math.PI / 2 - angle) < 0.21
    })
    if (straight) return { kind: 'rect', pts: [min, max] }
    if (fit.error > 0.09) return { kind: 'polygon', pts: corners }
  }
  if (fit.error < 0.12) return asEllipse(fit)
  // Forme fermée libre (boucle en 8, contour quelconque) : lissée, si elle est plus grande qu'une lettre.
  return diag > 70 ? smoothCurve(input, true) : null
}

export interface Ruler { x: number; y: number; angle: number }
export const RULER_HALF = 34

/** Coordonnées dans le repère de la règle : u le long de la règle, v en travers. */
export function rulerLocal(r: Ruler, p: XY): XY {
  const dx = p[0] - r.x, dy = p[1] - r.y, c = Math.cos(r.angle), s = Math.sin(r.angle)
  return [dx * c + dy * s, -dx * s + dy * c]
}
export function rulerWorld(r: Ruler, u: number, v: number): XY {
  const c = Math.cos(r.angle), s = Math.sin(r.angle)
  return [r.x + u * c - v * s, r.y + u * s + v * c]
}

/** Efface seulement la partie touchée d'un trait : renvoie les morceaux restants, ou null s'il n'est pas atteint. */
export function cutStroke(s: Extract<Element, { type: 'stroke' }>, at: XY, radius: number): Element[] | null {
  if (!hits(s, at, radius)) return null
  const reach = radius + s.size / 2, step = Math.max(0.5, Math.min(3, reach / 3))
  // On ajoute des points intermédiaires : un trait rapide en a peu.
  const dense: typeof s.pts = [s.pts[0]]
  for (let i = 1; i < s.pts.length; i++) {
    const [x0, y0, p0] = s.pts[i - 1], [x1, y1, p1] = s.pts[i]
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step))
    for (let k = 1; k <= n; k++) dense.push([x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n, p0 + ((p1 - p0) * k) / n])
  }
  const runs: (typeof s.pts)[] = [[]]
  for (const q of dense) {
    if (Math.hypot(q[0] - at[0], q[1] - at[1]) > reach) runs[runs.length - 1].push(q)
    else if (runs[runs.length - 1].length) runs.push([])
  }
  return runs.filter((r) => r.length > 1).map((pts, i) => ({ ...s, id: i ? `${s.id}~${Math.random().toString(36).slice(2, 8)}` : s.id, pts }))
}
