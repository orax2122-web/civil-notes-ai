/** Matrices en fractions exactes, avec démonstration. */
import { ONE, ZERO, add, div, equal, isZero, mul, neg, sub, text, type Rat } from './rational'
import { parseEquation } from './parse'
import { determinant, reduce, solveLinear, type Step } from './linear'

export type Matrix = Rat[][]
export const OPERATIONS = {
  add: 'A + B', sub: 'A − B', mul: 'A × B', transpose: 'Transposée', det: 'Déterminant', inverse: 'Inverse', adjugate: 'Matrice adjointe',
  rank: 'Rang', lu: 'Décomposition LU', solve: 'Résoudre AX = B', eigen: 'Valeurs et vecteurs propres', qr: 'Décomposition QR',
} as const
export type Operation = keyof typeof OPERATIONS
export const needsB = (op: Operation) => op === 'add' || op === 'sub' || op === 'mul' || op === 'solve'
/** Calculées par le moteur Python. */
export const needsEngine = (op: Operation) => op === 'eigen' || op === 'qr'

export function cell(source: string): Rat {
  const s = source.trim()
  if (!s) throw new Error('une case est vide')
  const e = parseEquation(`0 = ${s}`)
  if (e.coefficients.size) throw new Error(`« ${s} » n’est pas un nombre`)
  return e.constant
}
export const parseMatrix = (cells: string[][], name: string): Matrix => cells.map((r, i) => r.map((s, j) => {
  try { return cell(s) }
  catch (e) { throw new Error(`${name}, ligne ${i + 1}, colonne ${j + 1} : ${(e as Error).message}.`) }
}))

export interface MatrixResult { summary: string; matrices: { name: string; rows: string[][] }[]; method: string; formula: string; steps: Step[]; checks: string[] }

const table = (m: Matrix) => m.map((r) => r.map(text))
const transpose = (m: Matrix) => m[0].map((_, j) => m.map((r) => r[j]))
const product = (a: Matrix, b: Matrix) => a.map((r) => b[0].map((_, j) => r.reduce((s, v, k) => add(s, mul(v, b[k][j])), ZERO)))
const identity = (n: number): Matrix => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? ONE : ZERO)))
const same = (a: Matrix, b: Matrix) => a.every((r, i) => r.every((v, j) => equal(v, b[i][j])))
const paren = (x: Rat) => (x.n < 0n || x.d !== 1n ? `(${text(x)})` : text(x))
const size = (m: Matrix) => `${m.length} × ${m[0].length}`
const square = (a: Matrix) => { if (a.length !== a[0].length) throw new Error(`Cette opération demande une matrice carrée (A est ${size(a)}).`) }
const columns = (n: number) => Array.from({ length: n }, (_, j) => `la colonne ${j + 1}`)
const minor = (a: Matrix, i: number, j: number) => a.filter((_, r) => r !== i).map((r) => r.filter((_, c) => c !== j))

export function compute(op: Operation, A: Matrix, B?: Matrix): MatrixResult {
  const out = (summary: string, matrices: [string, Matrix][], formula: string, steps: Step[], checks: string[] = []): MatrixResult =>
    ({ summary, matrices: matrices.map(([name, m]) => ({ name, rows: table(m) })), method: OPERATIONS[op], formula, steps, checks })

  if (op === 'add' || op === 'sub') {
    if (A.length !== B!.length || A[0].length !== B![0].length) throw new Error(`A (${size(A)}) et B (${size(B!)}) doivent avoir les mêmes dimensions.`)
    const sign = op === 'add' ? '+' : '−'
    const C = A.map((r, i) => r.map((v, j) => (op === 'add' ? add : sub)(v, B![i][j])))
    return out(`C = A ${sign} B`, [['C', C]], `cᵢⱼ = aᵢⱼ ${sign} bᵢⱼ`, [{ title: 'Terme à terme', matrix: A.map((r, i) => r.map((v, j) => `${text(v)} ${sign} ${paren(B![i][j])}`)) }])
  }
  if (op === 'mul') {
    if (A[0].length !== B!.length) throw new Error(`Le nombre de colonnes de A (${A[0].length}) doit égaler le nombre de lignes de B (${B!.length}).`)
    const C = product(A, B!)
    const lines = C.flatMap((r, i) => r.map((v, j) => `c${i + 1},${j + 1} = ${A[i].map((a, k) => `${paren(a)}·${paren(B![k][j])}`).join(' + ')} = ${text(v)}`))
    return out('C = A × B', [['C', C]], 'cᵢⱼ = Σₖ aᵢₖ · bₖⱼ (ligne de A par colonne de B)', [{ title: 'Chaque élément', lines }])
  }
  if (op === 'transpose') return out('Transposée de A', [['Aᵀ', transpose(A)]], '(Aᵀ)ᵢⱼ = aⱼᵢ', [{ title: 'Les lignes deviennent les colonnes', matrix: table(transpose(A)) }])
  if (op === 'rank') {
    const r = reduce(A, columns(A[0].length), true, false)
    return out(`rang(A) = ${r.pivots.length}`, [['Forme réduite', r.m]], 'Le rang est le nombre de pivots de la forme réduite.', [{ title: 'Matrice de départ', matrix: table(A) }, ...r.steps, { title: `Pivots dans les colonnes ${r.pivots.map((c) => c + 1).join(', ') || '—'}` }])
  }
  if (op === 'solve') {
    if (B![0].length !== 1 || B!.length !== A.length) throw new Error(`B doit être une colonne de ${A.length} lignes.`)
    if (A[0].length > 5) throw new Error('La résolution est limitée à 5 inconnues.')
    const lines = A.map((r, i) => `${r.map((v, j) => `(${text(v)})*x${j + 1}`).join(' + ')} = ${text(B![i][0])}`)
    const s = solveLinear(lines, 'gauss-jordan')
    return { summary: [s.summary, ...s.values.map((v) => `${v.name} = ${v.exact}`)].join(' ; '), matrices: [], method: s.method, formula: s.formula, steps: s.steps, checks: s.checks }
  }
  square(A)
  const n = A.length
  if (op === 'det') {
    const det = determinant(A), steps: Step[] = [{ title: 'Matrice', matrix: table(A) }]
    if (n === 1) steps.push({ title: `det = ${text(det)}` })
    else if (n === 2) steps.push({ title: `det = ${paren(A[0][0])}·${paren(A[1][1])} − ${paren(A[0][1])}·${paren(A[1][0])} = ${text(det)}` })
    else {
      const m = A.map((r) => [...r])
      let swaps = 0
      for (let c = 0; c < n; c++) {
        const p = m.findIndex((r, i) => i >= c && !isZero(r[c]))
        if (p < 0) { steps.push({ title: `Colonne ${c + 1} : aucun pivot, le déterminant est nul`, matrix: table(m) }); break }
        if (p !== c) { [m[p], m[c]] = [m[c], m[p]]; swaps++; steps.push({ title: `Échange L${c + 1} ↔ L${p + 1} (le signe change)`, matrix: table(m) }) }
        const done: string[] = []
        for (let i = c + 1; i < n; i++) {
          if (isZero(m[i][c])) continue
          const k = div(m[i][c], m[c][c])
          m[i] = m[i].map((x, j) => sub(x, mul(k, m[c][j])))
          done.push(`L${i + 1} ← L${i + 1} − ${paren(k)}·L${c + 1}`)
        }
        if (done.length) steps.push({ title: done.join(' ; '), matrix: table(m) })
      }
      if (!isZero(det)) steps.push({ title: `det = ${swaps % 2 ? '− ' : ''}${m.map((r, i) => paren(r[i])).join(' · ')} = ${text(det)}` })
    }
    return out(`det(A) = ${text(det)}`, [], 'Élimination jusqu’à une matrice triangulaire : det = (−1)^échanges × produit de la diagonale.', steps)
  }
  if (op === 'inverse') {
    if (isZero(determinant(A))) return out('A n’est pas inversible : det(A) = 0.', [], 'Une matrice est inversible si et seulement si son déterminant est non nul.', [{ title: 'Forme réduite : une ligne nulle apparaît', matrix: table(reduce(A, columns(n), true, false).m) }])
    const r = reduce(A.map((row, i) => [...row, ...identity(n)[i]]), columns(n), true, false)
    const inv = r.m.map((row) => row.slice(n))
    return out('Inverse de A', [['A⁻¹', inv]], 'Gauss-Jordan sur [A | I] : on obtient [I | A⁻¹].', [{ title: 'Matrice [A | I]', matrix: table(A.map((row, i) => [...row, ...identity(n)[i]])) }, ...r.steps],
      [`A × A⁻¹ = I ${same(product(A, inv), identity(n)) ? '✓' : '✗'}`])
  }
  if (op === 'adjugate') {
    const C = A.map((r, i) => r.map((_, j) => { const d = n === 1 ? ONE : determinant(minor(A, i, j)); return (i + j) % 2 ? neg(d) : d }))
    const adj = transpose(C), det = determinant(A)
    return out('Matrice adjointe', [['adj(A)', adj]], 'adj(A) = Cᵀ, où Cᵢⱼ = (−1)^(i+j) · det(Mᵢⱼ) et Mᵢⱼ est A sans la ligne i ni la colonne j.',
      [{ title: 'Matrice des cofacteurs C', matrix: table(C) }, { title: 'On transpose', matrix: table(adj) }],
      [`A × adj(A) = det(A)·I, avec det(A) = ${text(det)} ${same(product(A, adj), identity(n).map((r) => r.map((v) => mul(v, det)))) ? '✓' : '✗'}`])
  }
  // Décomposition LU avec échanges de lignes : PA = LU.
  const U = A.map((r) => [...r]), L = A.map(() => Array<Rat>(n).fill(ZERO)), order = A.map((_, i) => i), steps: Step[] = []
  for (let c = 0; c < n; c++) {
    const p = U.findIndex((r, i) => i >= c && !isZero(r[c]))
    if (p < 0) { L[c][c] = ONE; continue }
    if (p !== c) { [U[p], U[c]] = [U[c], U[p]]; [L[p], L[c]] = [L[c], L[p]]; [order[p], order[c]] = [order[c], order[p]]; steps.push({ title: `Échange L${c + 1} ↔ L${p + 1}` }) }
    L[c][c] = ONE
    const done: string[] = []
    for (let i = c + 1; i < n; i++) {
      L[i][c] = div(U[i][c], U[c][c])
      if (isZero(L[i][c])) continue
      U[i] = U[i].map((x, j) => sub(x, mul(L[i][c], U[c][j])))
      done.push(`l${i + 1},${c + 1} = ${text(L[i][c])}`)
    }
    if (done.length) steps.push({ title: `Colonne ${c + 1} : ${done.join(' ; ')}`, matrix: table(U) })
  }
  const P = order.map((i) => identity(n)[i])
  return out('PA = LU', [['P', P], ['L', L], ['U', U]], 'On élimine sous la diagonale ; les multiplicateurs forment L, le résultat forme U.', steps,
    [`P × A = L × U ${same(product(P, A), product(L, U)) ? '✓' : '✗'}`])
}

/** Fraction pour le moteur Python : « -3/4 ». */
export const plain = (m: Matrix) => m.map((r) => r.map((v) => (v.d === 1n ? `${v.n}` : `${v.n}/${v.d}`)))
