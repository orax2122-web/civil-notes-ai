/** Systèmes linéaires : solution exacte, classement et démonstration selon la méthode choisie. */
import { ONE, ZERO, add, approx, div, equal, isOne, isZero, mul, neg, sub, text, type Rat } from './rational'
import { parseSystem, type Linear } from './parse'

export const METHODS = {
  gauss: 'Gauss', 'gauss-jordan': 'Gauss-Jordan', elimination: 'Élimination', substitution: 'Substitution', cramer: 'Cramer', lu: 'Décomposition LU',
} as const
export type Method = keyof typeof METHODS
export interface Step { title: string; lines?: string[]; matrix?: string[][] }
export interface Value { name: string; exact: string; approx: string }
export interface Solved {
  kind: 'unique' | 'infinite' | 'none'
  variables: string[]
  values: Value[]
  summary: string
  method: string
  formula: string
  steps: Step[]
  checks: string[]
}

const FORMULAS: Record<Method, string> = {
  gauss: 'On transforme la matrice augmentée [A|b] en forme triangulaire, puis on remonte.',
  'gauss-jordan': 'On transforme [A|b] jusqu’à la forme réduite : la solution se lit directement.',
  elimination: 'On combine les équations deux à deux pour faire disparaître une inconnue à la fois.',
  substitution: 'On isole une inconnue dans une équation et on la remplace dans les autres.',
  cramer: 'xᵢ = det(Aᵢ) / det(A), où Aᵢ est A dont la colonne i est remplacée par b. Exige det(A) ≠ 0.',
  lu: 'PA = LU, puis Ly = Pb (descente) et Ux = y (remontée). Exige det(A) ≠ 0.',
}

/** « 2x − y + 1/2 » */
export function format(c: Rat[], names: string[], k: Rat = ZERO): string {
  const parts: [boolean, string][] = []
  c.forEach((x, i) => {
    if (isZero(x)) return
    const minus = x.n < 0n, a = minus ? neg(x) : x
    parts.push([minus, (isOne(a) ? '' : a.d === 1n ? text(a) : `(${text(a)})`) + names[i]])
  })
  if (!isZero(k)) parts.push([k.n < 0n, text(k.n < 0n ? neg(k) : k)])
  return parts.map(([minus, p], i) => (i ? (minus ? ' − ' : ' + ') : minus ? '−' : '') + p).join('') || '0'
}
const row = (m: Rat[], names: string[]) => `${format(m.slice(0, -1), names)} = ${text(m[m.length - 1])}`
const table = (m: Rat[][]) => m.map((r) => r.map(text))
const L = (i: number) => `L${i + 1}`
const factor = (x: Rat) => (x.d === 1n && x.n >= 0n ? text(x) : `(${text(x)})`)
const combine = (i: number, k: Rat, p: number) => `${L(i)} ← ${L(i)} ${k.n < 0n ? '+' : '−'} ${factor(k.n < 0n ? neg(k) : k)}·${L(p)}`

/** Élimination avec pivots ; `full` = forme réduite (Gauss-Jordan). */
export function reduce(source: Rat[][], names: string[], full: boolean, asEquations: boolean) {
  const m = source.map((r) => [...r]), steps: Step[] = [], pivots: number[] = []
  const show = (title: string): Step => (asEquations ? { title, lines: m.map((r, i) => `(E${i + 1})  ${row(r, names)}`) } : { title, matrix: table(m) })
  const tag = (s: string) => (asEquations ? s.replace(/L(\d)/g, 'E$1') : s)
  let r = 0
  for (let c = 0; c < names.length && r < m.length; c++) {
    // Pivot le plus simple : 1 ou −1 quand il y en a un.
    let p = -1
    for (let i = r; i < m.length; i++) if (!isZero(m[i][c]) && (p < 0 || (m[i][c].d === 1n && (m[i][c].n === 1n || m[i][c].n === -1n) && !isOne(m[p][c])))) p = i
    if (p < 0) continue
    if (p !== r) { [m[p], m[r]] = [m[r], m[p]]; steps.push(show(tag(`Échange ${L(r)} ↔ ${L(p)}`))) }
    if (full && !isOne(m[r][c])) {
      const pivot = m[r][c]
      m[r] = m[r].map((x) => div(x, pivot))
      steps.push(show(tag(`${L(r)} ← ${L(r)} ÷ ${factor(pivot)}`)))
    }
    const done: string[] = []
    for (let i = full ? 0 : r + 1; i < m.length; i++) {
      if (i === r || isZero(m[i][c])) continue
      const k = div(m[i][c], m[r][c])
      m[i] = m[i].map((x, j) => sub(x, mul(k, m[r][j])))
      done.push(tag(combine(i, k, r)))
    }
    if (done.length) steps.push(show(`Élimination de ${names[c]} : ${done.join(' ; ')}`))
    pivots.push(c)
    r++
  }
  return { m, steps, pivots }
}

/** Solution générale à partir d'une forme échelonnée : remontée exacte, inconnues libres comme paramètres. */
function backSubstitute(m: Rat[][], pivots: number[], names: string[]) {
  const n = names.length
  // expr[j] = coefficients sur les n inconnues (seules les libres restent) puis la constante.
  const expr: Rat[][] = names.map((_, j) => [...names.map((_, i) => (i === j ? ONE : ZERO)), ZERO])
  const steps: string[] = []
  for (let r = pivots.length - 1; r >= 0; r--) {
    const c = pivots[r]
    let e = [...Array<Rat>(n).fill(ZERO), m[r][n]]
    for (let j = c + 1; j < n; j++) if (!isZero(m[r][j])) e = e.map((x, i) => sub(x, mul(m[r][j], expr[j][i])))
    expr[c] = e.map((x) => div(x, m[r][c]))
    steps.push(`De « ${row(m[r], names)} » : ${names[c]} = ${format(expr[c].slice(0, n), names, expr[c][n])}`)
  }
  return { expr, steps }
}

export function determinant(a: Rat[][]): Rat {
  const m = a.map((r) => [...r])
  let det = ONE
  for (let c = 0; c < m.length; c++) {
    const p = m.findIndex((r, i) => i >= c && !isZero(r[c]))
    if (p < 0) return ZERO
    if (p !== c) { [m[p], m[c]] = [m[c], m[p]]; det = neg(det) }
    det = mul(det, m[c][c])
    for (let i = c + 1; i < m.length; i++) { const k = div(m[i][c], m[c][c]); m[i] = m[i].map((x, j) => sub(x, mul(k, m[c][j]))) }
  }
  return det
}

function cramer(A: Rat[][], b: Rat[], names: string[]): Step[] {
  const d = determinant(A)
  const steps: Step[] = [{ title: `det(A) = ${text(d)} ≠ 0 : la règle s’applique`, matrix: table(A) }]
  names.forEach((name, i) => {
    const Ai = A.map((r, k) => r.map((x, j) => (j === i ? b[k] : x)))
    const di = determinant(Ai)
    steps.push({ title: `det(A${i + 1}) = ${text(di)}, donc ${name} = ${factor(di)} / ${factor(d)} = ${text(div(di, d))}`, matrix: table(Ai) })
  })
  return steps
}

function lu(A: Rat[][], b: Rat[], names: string[]): Step[] {
  const n = A.length, U = A.map((r) => [...r]), order = A.map((_, i) => i)
  const Lm = A.map(() => Array<Rat>(n).fill(ZERO))
  for (let c = 0; c < n; c++) {
    const p = U.findIndex((r, i) => i >= c && !isZero(r[c]))
    if (p !== c) { [U[p], U[c]] = [U[c], U[p]]; [Lm[p], Lm[c]] = [Lm[c], Lm[p]]; [order[p], order[c]] = [order[c], order[p]] }
    Lm[c][c] = ONE
    for (let i = c + 1; i < n; i++) { Lm[i][c] = div(U[i][c], U[c][c]); U[i] = U[i].map((x, j) => sub(x, mul(Lm[i][c], U[c][j]))) }
  }
  const pb = order.map((i) => b[i]), y: Rat[] = [], x: Rat[] = Array(n).fill(ZERO)
  for (let i = 0; i < n; i++) y[i] = y.reduce((s, v, j) => sub(s, mul(Lm[i][j], v)), pb[i])
  for (let i = n - 1; i >= 0; i--) x[i] = div(x.reduce((s, v, j) => (j > i ? sub(s, mul(U[i][j], v)) : s), y[i]), U[i][i])
  return [
    { title: order.some((v, i) => v !== i) ? `Ordre des lignes (matrice P) : ${order.map(L).join(', ')}` : 'Aucun échange de lignes (P = identité)' },
    { title: 'Matrice L', matrix: table(Lm) },
    { title: 'Matrice U', matrix: table(U) },
    { title: 'Descente Ly = Pb', lines: y.map((v, i) => `y${i + 1} = ${text(v)}`) },
    { title: 'Remontée Ux = y', lines: names.map((name, i) => `${name} = ${text(x[i])}`).reverse() },
  ]
}

function substitution(source: Rat[][], names: string[]): Step[] {
  const n = names.length, steps: Step[] = []
  let rows = source.map((r, i) => ({ r: [...r], id: i }))
  const solved: { c: number; e: Rat[] }[] = [] // e : coefficients puis constante
  for (;;) {
    const candidates = rows.flatMap(({ r }, at) => r.slice(0, n).flatMap((x, c) => (isZero(x) ? [] : [{ at, c, unit: x.d === 1n && (x.n === 1n || x.n === -1n) }])))
    const choice = candidates.find((x) => x.unit) ?? candidates[0]
    if (!choice) break
    const { at, c } = choice, { r, id } = rows[at]
    const e = [...names.map((_, j) => (j === c ? ZERO : neg(div(r[j], r[c])))), div(r[n], r[c])]
    const isolated = `${names[c]} = ${format(e.slice(0, n), names, e[n])}`
    rows = rows.filter((_, i) => i !== at).map((o) => {
      const k = o.r[c]
      if (isZero(k)) return o
      const next = o.r.map((x, j) => (j === c ? ZERO : j === n ? sub(x, mul(k, e[n])) : add(x, mul(k, e[j]))))
      return { id: o.id, r: next }
    })
    solved.push({ c, e })
    steps.push({
      title: `Dans l’équation ${id + 1}, on isole ${names[c]} : ${isolated}`,
      lines: rows.length ? [`Après remplacement de ${names[c]} :`, ...rows.map((o) => `(E${o.id + 1})  ${row(o.r, names)}`)] : undefined,
    })
  }
  for (const o of rows) steps.push({ title: `L’équation ${o.id + 1} devient 0 = ${text(o.r[n])} : ${isZero(o.r[n]) ? 'toujours vraie' : 'impossible'}` })
  if (rows.every((o) => isZero(o.r[n])) && solved.length) {
    const expr: Rat[][] = names.map((_, j) => [...names.map((_, i) => (i === j ? ONE : ZERO)), ZERO])
    const lines: string[] = []
    for (const { c, e } of [...solved].reverse()) {
      let out = [...Array<Rat>(n).fill(ZERO), e[n]]
      for (let j = 0; j < n; j++) if (!isZero(e[j])) out = out.map((x, i) => add(x, mul(e[j], expr[j][i])))
      expr[c] = out
      lines.push(`${names[c]} = ${format(out.slice(0, n), names, out[n])}`)
    }
    steps.push({ title: 'On remonte les substitutions', lines })
  }
  return steps
}

export function solveLinear(lines: string[], method: Method = 'gauss'): Solved {
  const { variables: names, equations } = parseSystem(lines)
  const n = names.length
  const M = equations.map((e) => [...names.map((v) => e.coefficients.get(v) ?? ZERO), e.constant])
  const start: Step[] = [
    { title: `Inconnues reconnues : ${names.join(', ')}` },
    { title: 'Forme ordonnée', lines: M.map((r, i) => `(E${i + 1})  ${row(r, names)}`) },
  ]
  if (method !== 'elimination' && method !== 'substitution') start.push({ title: 'Matrice augmentée [A|b]', matrix: table(M) })

  // Le classement vient toujours de la forme réduite, quelle que soit la méthode affichée.
  const full = reduce(M, names, true, false)
  const impossible = full.m.some((r) => r.slice(0, n).every(isZero) && !isZero(r[n]))
  const kind: Solved['kind'] = impossible ? 'none' : full.pivots.length < n ? 'infinite' : 'unique'

  let steps: Step[], used: Method = method
  const square = M.length === n, A = M.map((r) => r.slice(0, n)), b = M.map((r) => r[n])
  if ((method === 'cramer' || method === 'lu') && (!square || isZero(determinant(A)))) {
    used = 'gauss'
    start.push({ title: `${METHODS[method]} ne s’applique pas : ${square ? 'det(A) = 0' : 'le système n’est pas carré'}. On poursuit par Gauss.` })
  }
  if (used === 'cramer') steps = cramer(A, b, names)
  else if (used === 'lu') steps = lu(A, b, names)
  else if (used === 'substitution') steps = substitution(M, names)
  else if (used === 'gauss-jordan') steps = full.steps
  else {
    const forward = reduce(M, names, false, used === 'elimination')
    steps = forward.steps
    if (!impossible) steps.push({ title: 'Remontée', lines: backSubstitute(forward.m, forward.pivots, names).steps })
  }

  const { expr } = backSubstitute(full.m, full.pivots, names)
  const free = names.filter((_, i) => !full.pivots.includes(i))
  const values: Value[] = kind === 'none' ? [] : names.map((name, i) => free.includes(name)
    ? { name, exact: `${name} (libre)`, approx: '' }
    : { name, exact: format(expr[i].slice(0, n), names, expr[i][n]), approx: expr[i].slice(0, n).every(isZero) ? approx(expr[i][n]) : '' })
  const summary = kind === 'none' ? 'Aucune solution : les équations sont incompatibles.'
    : kind === 'infinite' ? `Infinité de solutions, selon ${free.join(', ')}.`
    : 'Solution unique.'
  if (kind === 'none') steps.push({ title: 'Une ligne se réduit à 0 = valeur non nulle : le système est incompatible.', matrix: table(full.m) })

  // Vérification exacte dans les équations de départ.
  const checks = kind === 'none' ? [] : equations.map((q, i) => {
    const value = (side: Linear) => {
      let out = [...Array<Rat>(n).fill(ZERO), side.k]
      names.forEach((v, j) => { const k = side.c.get(v); if (k && !isZero(k)) out = out.map((x, t) => add(x, mul(k, expr[j][t]))) })
      return out
    }
    const l = value(q.left), r = value(q.right)
    const ok = l.every((x, t) => equal(x, r[t]))
    return `Équation ${i + 1} : ${format(l.slice(0, n), names, l[n])} = ${format(r.slice(0, n), names, r[n])} ${ok ? '✓' : '✗'}`
  })
  return { kind, variables: names, values, summary, method: METHODS[used], formula: FORMULAS[used], steps: [...start, ...steps], checks }
}
