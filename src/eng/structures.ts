/** Sections, poutres continues (hyperstatiques) et treillis. */
import { fmt, type Load } from './math'

const n = (v: number) => fmt(v, 4)

// ---------- Sections (cotes en mm) ----------
export interface Rect { b: number; h: number; x: number; y: number; hole?: boolean }
export type Shape = 'rect' | 'hollow' | 'circle' | 'tube' | 'I' | 'T'

export function shapeRects(shape: Shape, d: Record<string, number>): Rect[] {
  const { b, h, t, tw, tf } = d
  const bad = () => { throw new Error('Cotes impossibles : vérifiez les épaisseurs.') }
  if (shape === 'rect') return [{ b, h, x: 0, y: 0 }]
  if (shape === 'hollow') return 2 * t < Math.min(b, h) ? [{ b, h, x: 0, y: 0 }, { b: b - 2 * t, h: h - 2 * t, x: t, y: t, hole: true }] : bad()
  if (tw >= b || 2 * tf >= h) bad()
  if (shape === 'I') return [{ b, h: tf, x: 0, y: 0 }, { b: tw, h: h - 2 * tf, x: (b - tw) / 2, y: tf }, { b, h: tf, x: 0, y: h - tf }]
  return [{ b: tw, h: h - tf, x: (b - tw) / 2, y: 0 }, { b, h: tf, x: 0, y: h - tf }] // T, semelle en haut
}

export interface Section { A: number; xg: number; yg: number; Ix: number; Iy: number; Wx: number; Wy: number; ix: number; iy: number }

export function rectSection(rects: Rect[]): Section {
  if (!rects.length || rects.some((r) => !(r.b > 0 && r.h > 0))) throw new Error('Donnée insuffisante : les dimensions doivent être positives.')
  const solid = rects.filter((r) => !r.hole)
  solid.forEach((a, i) => solid.slice(i + 1).forEach((c) => {
    if (Math.min(a.x + a.b, c.x + c.b) - Math.max(a.x, c.x) > 1e-9 && Math.min(a.y + a.h, c.y + c.h) - Math.max(a.y, c.y) > 1e-9) throw new Error('Deux rectangles se chevauchent.')
  }))
  let A = 0, Sx = 0, Sy = 0
  for (const r of rects) { const a = (r.hole ? -1 : 1) * r.b * r.h; A += a; Sx += a * (r.x + r.b / 2); Sy += a * (r.y + r.h / 2) }
  const xg = Sx / A, yg = Sy / A
  let Ix = 0, Iy = 0
  for (const r of rects) {
    const k = r.hole ? -1 : 1, a = r.b * r.h
    Ix += k * ((r.b * r.h ** 3) / 12 + a * (r.y + r.h / 2 - yg) ** 2) // Huygens
    Iy += k * ((r.h * r.b ** 3) / 12 + a * (r.x + r.b / 2 - xg) ** 2)
  }
  const dy = Math.max(...solid.map((r) => r.y + r.h)) - yg, dyb = yg - Math.min(...solid.map((r) => r.y))
  const dx = Math.max(...solid.map((r) => r.x + r.b)) - xg, dxl = xg - Math.min(...solid.map((r) => r.x))
  return { A, xg, yg, Ix, Iy, Wx: Ix / Math.max(dy, dyb), Wy: Iy / Math.max(dx, dxl), ix: Math.sqrt(Ix / A), iy: Math.sqrt(Iy / A) }
}

export function circleSection(D: number, t = D / 2): Section {
  if (!(D > 0 && t > 0 && t <= D / 2)) throw new Error('Cotes impossibles : vérifiez le diamètre et l’épaisseur.')
  const d = D - 2 * t, A = (Math.PI / 4) * (D ** 2 - d ** 2), I = (Math.PI / 64) * (D ** 4 - d ** 4)
  return { A, xg: D / 2, yg: D / 2, Ix: I, Iy: I, Wx: I / (D / 2), Wy: I / (D / 2), ix: Math.sqrt(I / A), iy: Math.sqrt(I / A) }
}

export const sectionReport = (title: string, s: Section) => [
  `SECTION : ${title}`,
  `  Aire A = ${n(s.A / 100)} cm²`,
  `  Centre de gravité : x = ${n(s.xg)} mm ; y = ${n(s.yg)} mm (depuis le coin bas gauche)`,
  `  Ix = ${n(s.Ix / 1e4)} cm⁴ ; Iy = ${n(s.Iy / 1e4)} cm⁴`,
  `  Wel,x = ${n(s.Wx / 1e3)} cm³ ; Wel,y = ${n(s.Wy / 1e3)} cm³`,
  `  ix = ${n(s.ix / 10)} cm ; iy = ${n(s.iy / 10)} cm`,
  'Axes passant par le centre de gravité ; angles vifs (sans congés).',
].join('\n')

// ---------- Résolution d'un système de rigidité ----------
function solveStiffness(K: number[][], F: number[], fixed: boolean[]) {
  const free = F.map((_, i) => i).filter((i) => !fixed[i])
  const m = free.map((i) => [...free.map((j) => K[i][j]), F[i]])
  const diag = free.map((i) => Math.abs(K[i][i]))
  const N = free.length
  for (let c = 0; c < N; c++) {
    // Matrice symétrique définie positive si la structure est stable : un pivot nul révèle un mécanisme.
    if (!(Math.abs(m[c][c]) > 1e-9 * diag[c])) throw new Error('Structure instable (mécanisme) : vérifiez les appuis et les barres.')
    for (let r = c + 1; r < N; r++) { const k = m[r][c] / m[c][c]; if (k) for (let j = c; j <= N; j++) m[r][j] -= k * m[c][j] }
  }
  const u = F.map(() => 0)
  for (let r = N - 1; r >= 0; r--) {
    let s = m[r][N]
    for (let j = r + 1; j < N; j++) s -= m[r][j] * u[free[j]]
    u[free[r]] = s / m[r][r]
  }
  return u
}

// ---------- Poutre continue (kN, m), EI constant ----------
export interface Support { x: number; fixed: boolean }
export interface Continuous { L: number; supports: Support[]; loads: Load[]; E?: number; I?: number }

export function solveContinuous({ L, supports, loads, E, I }: Continuous) {
  if (!(L > 0)) throw new Error('Donnée insuffisante : la longueur doit être positive.')
  if (!loads.length) throw new Error('Donnée insuffisante : ajoutez au moins une charge.')
  if (!supports.length) throw new Error('Donnée insuffisante : ajoutez au moins un appui.')
  if (supports.some((s) => !(s.x >= 0 && s.x <= L))) throw new Error('Un appui est hors de la poutre.')
  for (const l of loads) {
    const end = l.kind === 'uniform' ? l.b : l.a
    if (![l.value, l.a, end].every(Number.isFinite) || l.a < 0 || end > L || (l.kind === 'uniform' && l.b <= l.a)) throw new Error('Une charge est incomplète ou hors de la poutre.')
  }
  const tol = L * 1e-6
  const nodes = [0, L, ...supports.map((s) => s.x), ...loads.flatMap((l) => (l.kind === 'uniform' ? [l.a, l.b] : [l.a]))]
    .sort((a, b) => a - b).filter((x, i, all) => !i || x - all[i - 1] > tol)
  const node = (x: number) => nodes.reduce((best, v, i) => (Math.abs(v - x) < Math.abs(nodes[best] - x) ? i : best), 0)
  const hasEI = !!(E && I && E > 0 && I > 0)
  const EI = hasEI ? E! * I! * 0.01 : 1 // les réactions ne dépendent pas de EI s'il est constant
  const size = nodes.length * 2
  const K = Array.from({ length: size }, () => Array<number>(size).fill(0))
  const F = Array<number>(size).fill(0)
  const q: number[] = []
  for (let e = 0; e < nodes.length - 1; e++) {
    const h = nodes[e + 1] - nodes[e], mid = nodes[e] + h / 2
    q[e] = loads.reduce((s, l) => s + (l.kind === 'uniform' && mid > l.a && mid < l.b ? l.value : 0), 0)
    const k = [[12, 6 * h, -12, 6 * h], [6 * h, 4 * h * h, -6 * h, 2 * h * h], [-12, -6 * h, 12, -6 * h], [6 * h, 2 * h * h, -6 * h, 4 * h * h]]
    const f = [(-q[e] * h) / 2, (-q[e] * h * h) / 12, (-q[e] * h) / 2, (q[e] * h * h) / 12]
    for (let i = 0; i < 4; i++) {
      F[2 * e + i] += f[i]
      for (let j = 0; j < 4; j++) K[2 * e + i][2 * e + j] += (EI * k[i][j]) / h ** 3
    }
  }
  for (const l of loads) {
    if (l.kind === 'point') F[2 * node(l.a)] -= l.value
    if (l.kind === 'moment') F[2 * node(l.a) + 1] += l.value
  }
  const fixed = Array<boolean>(size).fill(false)
  for (const s of supports) { fixed[2 * node(s.x)] = true; if (s.fixed) fixed[2 * node(s.x) + 1] = true }
  const u = solveStiffness(K, F, fixed)
  const residual = (i: number) => K[i].reduce((s, v, j) => s + v * u[j], 0) - F[i]
  const reactions = [...new Set(supports.map((s) => node(s.x)))].sort((a, b) => a - b)
    .map((i) => ({ x: nodes[i], R: residual(2 * i), M: fixed[2 * i + 1] ? residual(2 * i + 1) : 0, fixed: fixed[2 * i + 1] }))

  const at = (x: number) => {
    let V = 0, M = 0
    for (const r of reactions) if (r.x < x) { V += r.R; M += r.R * (x - r.x) - r.M }
    for (const l of loads) {
      if (l.kind === 'point') { if (l.a < x) { V -= l.value; M -= l.value * (x - l.a) } }
      else if (l.kind === 'moment') { if (l.a < x) M -= l.value }
      else { const len = Math.max(0, Math.min(x, l.b) - l.a); V -= l.value * len; M -= l.value * len * (x - l.a - len / 2) }
    }
    return { V, M }
  }
  const points: { x: number; V: number; M: number }[] = [], deflection: number[] = []
  for (let e = 0; e < nodes.length - 1; e++) {
    const h = nodes[e + 1] - nodes[e], steps = Math.max(40, Math.ceil((1200 * h) / L))
    const xs = Array.from({ length: steps + 1 }, (_, i) => (h * i) / steps)
    // Ajoute le point d'effort tranchant nul, où le moment est extrême.
    const v0 = at(nodes[e] + h * 1e-9).V
    if (q[e] && v0 / q[e] > 0 && v0 / q[e] < h) xs.push(v0 / q[e])
    xs.sort((a, b) => a - b)
    for (const s of xs) {
      const x = nodes[e] + Math.min(h * (1 - 1e-9), Math.max(h * 1e-9, s)), r = s / h
      points.push({ x: nodes[e] + s, ...at(x) })
      deflection.push(u[2 * e] * (1 - 3 * r * r + 2 * r ** 3) + u[2 * e + 1] * h * (r - 2 * r * r + r ** 3) + u[2 * e + 2] * (3 * r * r - 2 * r ** 3) + u[2 * e + 3] * h * (r ** 3 - r * r)
        - (q[e] * s * s * (h - s) ** 2) / (24 * EI))
    }
  }
  const extreme = (key: 'V' | 'M') => points.reduce((best, p) => (Math.abs(p[key]) > Math.abs(best[key]) + 1e-9 ? p : best), points[0])
  let fmax: { x: number; value: number } | undefined
  if (hasEI) deflection.forEach((d, i) => { if (!fmax || Math.abs(d) > Math.abs(fmax.value)) fmax = { x: points[i].x, value: d } })
  return { reactions, points, Vmax: extreme('V'), Mmax: extreme('M'), deflection: hasEI ? deflection : undefined, fmax }
}

export function continuousReport(beam: Continuous, s: ReturnType<typeof solveContinuous>) {
  return [
    `POUTRE CONTINUE – L = ${n(beam.L)} m, ${s.reactions.length} appui(s)`,
    'Données (charges vers le bas positives) :',
    ...beam.loads.map((l) => (l.kind === 'uniform' ? `  q = ${n(l.value)} kN/m de ${n(l.a)} à ${n(l.b)} m` : l.kind === 'point' ? `  P = ${n(l.value)} kN à x = ${n(l.a)} m` : `  C = ${n(l.value)} kN·m à x = ${n(l.a)} m`)),
    'Méthode : rigidité (déplacements), EI constant.',
    'Réactions :',
    ...s.reactions.map((r) => `  x = ${n(r.x)} m : R = ${n(r.R)} kN${r.fixed ? ` ; M = ${n(r.M)} kN·m (encastrement)` : ''}`),
    `  |V| max : ${n(s.Vmax.V)} kN à x = ${n(s.Vmax.x)} m`,
    `  |M| max : ${n(s.Mmax.M)} kN·m à x = ${n(s.Mmax.x)} m`,
    s.fmax ? `  Flèche max : ${n(s.fmax.value * 1000)} mm à x = ${n(s.fmax.x)} m` : '  Flèche : non calculée (E et I non fournis).',
  ].join('\n')
}

// ---------- Treillis plan articulé (kN, m) ----------
export interface Truss { nodes: [number, number][]; bars: [number, number][]; supports: { node: number; x: boolean; y: boolean }[]; loads: { node: number; fx: number; fy: number }[] }

export function solveTruss({ nodes, bars, supports, loads }: Truss) {
  if (nodes.length < 2 || !bars.length) throw new Error('Donnée insuffisante : il faut au moins deux nœuds et une barre.')
  const check = (i: number) => { if (!(Number.isInteger(i) && i >= 0 && i < nodes.length)) throw new Error(`Le nœud ${i + 1} n’existe pas.`) }
  const size = nodes.length * 2
  const K = Array.from({ length: size }, () => Array<number>(size).fill(0))
  const F = Array<number>(size).fill(0), fixed = Array<boolean>(size).fill(false)
  const geometry = bars.map(([i, j]) => {
    check(i); check(j)
    const dx = nodes[j][0] - nodes[i][0], dy = nodes[j][1] - nodes[i][1], len = Math.hypot(dx, dy)
    if (!(len > 0)) throw new Error('Une barre a une longueur nulle.')
    const c = dx / len, s = dy / len, v = [-c, -s, c, s], dof = [2 * i, 2 * i + 1, 2 * j, 2 * j + 1]
    dof.forEach((p, a) => dof.forEach((q, b) => { K[p][q] += (v[a] * v[b]) / len }))
    return { len, v, dof }
  })
  for (const s of supports) { check(s.node); if (s.x) fixed[2 * s.node] = true; if (s.y) fixed[2 * s.node + 1] = true }
  for (const l of loads) { check(l.node); F[2 * l.node] += l.fx; F[2 * l.node + 1] -= l.fy }
  if (!loads.length) throw new Error('Donnée insuffisante : ajoutez au moins une charge.')
  // Un nœud relié à aucune barre ni appui rendrait la structure instable.
  const u = solveStiffness(K, F, fixed)
  const clean = (v: number) => (Math.abs(v) < 1e-8 ? 0 : v)
  const forces = geometry.map((g) => clean(g.v.reduce((sum, v, a) => sum + v * u[g.dof[a]], 0) / g.len))
  const residual = (i: number) => clean(K[i].reduce((sum, v, j) => sum + v * u[j], 0) - F[i])
  const reactions = supports.map((s) => ({ node: s.node, rx: s.x ? residual(2 * s.node) : 0, ry: s.y ? residual(2 * s.node + 1) : 0 }))
  const dofs = fixed.filter(Boolean).length
  return { forces, reactions, hyperstatic: bars.length + dofs > 2 * nodes.length }
}

export const trussReport = (t: Truss, r: ReturnType<typeof solveTruss>) => [
  `TREILLIS – ${t.nodes.length} nœuds, ${t.bars.length} barres`,
  'Efforts normaux (+ traction, − compression) :',
  ...t.bars.map(([i, j], k) => `  barre ${i + 1}-${j + 1} : N = ${n(r.forces[k])} kN ${r.forces[k] > 0 ? '(traction)' : r.forces[k] < 0 ? '(compression)' : ''}`),
  'Réactions (Rx vers la droite, Ry vers le haut) :',
  ...r.reactions.map((s) => `  nœud ${s.node + 1} : Rx = ${n(s.rx)} kN ; Ry = ${n(s.ry)} kN`),
  r.hyperstatic ? 'Treillis hyperstatique : efforts calculés avec la même rigidité EA pour toutes les barres.' : 'Nœuds articulés, charges aux nœuds, poids propre non compté.',
].join('\n')
