/** Équations, systèmes, matrices, statistiques, intégrales. */
import { compile, fmt, parseNumber } from './math'

const n6 = (v: number) => fmt(v, 6)

// ---------- Équations f(x) = g(x) sur un intervalle ----------
export function solve(equation: string, a: number, b: number) {
  const sides = equation.split('=')
  if (sides.length > 2) throw new Error('Une seule égalité par équation.')
  const left = compile(sides[0]), right = sides[1] ? compile(sides[1]) : () => 0
  const f = (x: number) => left(x) - right(x)
  if (!(b > a)) throw new Error('La borne supérieure doit dépasser la borne inférieure.')
  const N = 4000, xs = Array.from({ length: N + 1 }, (_, i) => a + ((b - a) * i) / N), ys = xs.map(f)
  if (ys.filter((y) => y === 0).length > 20) throw new Error('L’équation est vraie sur tout un intervalle.')
  const scale = (x: number) => 1e-7 * Math.max(1, Math.abs(left(x)), Math.abs(right(x)))
  const roots: number[] = []
  const keep = (x: number) => {
    // Un changement de signe à travers une asymptote n'est pas une solution.
    if (Number.isFinite(f(x)) && Math.abs(f(x)) <= scale(x) && !roots.some((r) => Math.abs(r - x) < (b - a) / N)) roots.push(Math.abs(x) < 1e-9 ? 0 : x)
  }
  for (let i = 0; i <= N; i++) {
    if (ys[i] === 0) keep(xs[i])
    if (i && ys[i - 1] * ys[i] < 0) {
      let lo = xs[i - 1], hi = xs[i]
      for (let k = 0; k < 80; k++) { const m = (lo + hi) / 2; if (f(lo) * f(m) <= 0) hi = m; else lo = m }
      keep((lo + hi) / 2)
    }
    // Racine double : la courbe touche l'axe sans le traverser.
    if (i && i < N && Math.abs(ys[i]) < Math.abs(ys[i - 1]) && Math.abs(ys[i]) <= Math.abs(ys[i + 1]) && ys[i - 1] * ys[i + 1] > 0) {
      let lo = xs[i - 1], hi = xs[i + 1]
      for (let k = 0; k < 100; k++) { const p = lo + (hi - lo) / 3, q = hi - (hi - lo) / 3; if (Math.abs(f(p)) < Math.abs(f(q))) hi = q; else lo = p }
      keep((lo + hi) / 2)
    }
  }
  return roots.sort((p, q) => p - q)
}

// ---------- Matrices ----------
export type Matrix = number[][]
export function parseMatrix(text: string, name: string): Matrix {
  const rows = text.trim().split('\n').filter((l) => l.trim()).map((l) => l.trim().split(/[\s;]+/).filter(Boolean).map((s) => {
    const v = parseNumber(s)
    if (v === undefined) throw new Error(`${name} : « ${s} » n’est pas un nombre.`)
    return v
  }))
  if (!rows.length) throw new Error(`${name} est vide.`)
  if (rows.some((r) => r.length !== rows[0].length)) throw new Error(`${name} : toutes les lignes doivent avoir le même nombre de valeurs.`)
  if (rows.length > 12 || rows[0].length > 13) throw new Error(`${name} est trop grande (12 lignes au plus).`)
  return rows
}
export const showMatrix = (m: Matrix) => m.map((r) => '  [ ' + r.map(n6).join('   ') + ' ]').join('\n')
export const transpose = (m: Matrix) => m[0].map((_, j) => m.map((r) => r[j]))
export function sumMatrix(a: Matrix, b: Matrix, sign = 1) {
  if (a.length !== b.length || a[0].length !== b[0].length) throw new Error('A et B doivent avoir les mêmes dimensions.')
  return a.map((r, i) => r.map((v, j) => v + sign * b[i][j]))
}
export function product(a: Matrix, b: Matrix) {
  if (a[0].length !== b.length) throw new Error('Le nombre de colonnes de A doit égaler le nombre de lignes de B.')
  return a.map((r) => b[0].map((_, j) => r.reduce((s, v, k) => s + v * b[k][j], 0)))
}
/** Élimination de Gauss-Jordan de [A | B] avec pivot partiel. */
function eliminate(a: Matrix, b: Matrix) {
  const n = a.length
  if (a[0].length !== n) throw new Error('La matrice A doit être carrée.')
  const m = a.map((r, i) => [...r, ...b[i]])
  const tiny = 1e-12 * Math.max(...a.flat().map(Math.abs), 1e-300)
  let det = 1
  for (let c = 0; c < n; c++) {
    let p = c
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r
    if (Math.abs(m[p][c]) <= tiny) return { det: 0, x: null }
    if (p !== c) { [m[p], m[c]] = [m[c], m[p]]; det = -det }
    det *= m[c][c]
    const pivot = m[c][c]
    m[c] = m[c].map((v) => v / pivot)
    for (let r = 0; r < n; r++) if (r !== c) { const k = m[r][c]; m[r] = m[r].map((v, j) => v - k * m[c][j]) }
  }
  return { det, x: m.map((r) => r.slice(n)) }
}
export const determinant = (a: Matrix) => eliminate(a, a.map(() => [])).det
export function inverse(a: Matrix) {
  const { x } = eliminate(a, a.map((_, i) => a.map((_, j) => +(i === j))))
  if (!x) throw new Error('Matrice non inversible (déterminant nul).')
  return x
}
/** Système donné en matrice augmentée : une équation par ligne, second membre en dernier. */
export function linearSystem(augmented: Matrix) {
  if (augmented[0].length !== augmented.length + 1) throw new Error('Il faut n lignes de n coefficients suivis du second membre.')
  const { x } = eliminate(augmented.map((r) => r.slice(0, -1)), augmented.map((r) => [r[r.length - 1]]))
  if (!x) throw new Error('Pas de solution unique (système singulier).')
  return x.map((r) => r[0])
}

// ---------- Statistiques ----------
export function statistics(x: number[]) {
  if (!x.length) throw new Error('Saisissez au moins une valeur.')
  const s = [...x].sort((a, b) => a - b), n = x.length
  const total = x.reduce((a, v) => a + v, 0), mean = total / n
  const ss = x.reduce((a, v) => a + (v - mean) ** 2, 0)
  return { n, total, mean, median: (s[Math.floor((n - 1) / 2)] + s[Math.ceil((n - 1) / 2)]) / 2, min: s[0], max: s[n - 1], sigma: Math.sqrt(ss / n), s: n > 1 ? Math.sqrt(ss / (n - 1)) : undefined }
}
export function regression(x: number[], y: number[]) {
  if (x.length !== y.length || x.length < 2) throw new Error('La régression demande autant de y que de x, au moins deux.')
  const mx = statistics(x).mean, my = statistics(y).mean
  let sxx = 0, syy = 0, sxy = 0
  x.forEach((v, i) => { sxx += (v - mx) ** 2; syy += (y[i] - my) ** 2; sxy += (v - mx) * (y[i] - my) })
  if (!sxx) throw new Error('Les x sont tous égaux : pas de droite de régression.')
  const a = sxy / sxx
  return { a, b: my - a * mx, r2: syy ? sxy ** 2 / (sxx * syy) : 1 }
}

// ---------- Intégrale et dérivée ----------
export function integrate(f: (x: number) => number, a: number, b: number) {
  const simpson = (n: number) => {
    const h = (b - a) / n
    let s = 0
    for (let i = 0; i <= n; i++) {
      const y = f(a + i * h)
      if (!Number.isFinite(y)) throw new Error(`La fonction n’est pas définie en x = ${n6(a + i * h)}.`)
      s += y * (i === 0 || i === n ? 1 : i % 2 ? 4 : 2)
    }
    return (s * h) / 3
  }
  const coarse = simpson(2000), fine = simpson(4000)
  if (Math.abs(fine - coarse) > 1e-5 * Math.max(1, Math.abs(fine))) throw new Error('Intégrale incertaine (singularité ou oscillations rapides) : résultat non affiché.')
  return Math.abs(fine) < 1e-12 ? 0 : fine
}
export function derivative(f: (x: number) => number, x: number) {
  const h = 1e-5 * Math.max(1, Math.abs(x))
  const left = (f(x) - f(x - h)) / h, right = (f(x + h) - f(x)) / h
  if (!Number.isFinite(left + right) || Math.abs(left - right) > 1e-2 * Math.max(1, Math.abs(left))) throw new Error('La fonction n’est pas dérivable en ce point.')
  return (f(x + h) - f(x - h)) / (2 * h)
}
