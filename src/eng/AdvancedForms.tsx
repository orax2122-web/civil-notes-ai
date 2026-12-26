import { useState } from 'react'
import { derivative, determinant, integrate, inverse, linearSystem, parseMatrix, product, regression, showMatrix, solve, statistics, sumMatrix, transpose } from './advanced'
import { compile, fmt, parseNumber } from './math'
import type { Result } from './Tools'

type Props = { run(fn: () => Result): void; stale(): void }
const n6 = (v: number) => fmt(v, 6)
const need = (s: string, label: string) => {
  const v = parseNumber(s)
  if (v === undefined) throw new Error(`Donnée insuffisante : ${label}.`)
  return v
}
const list = (text: string) => text.split(/[\s;]+/).filter(Boolean).map((s) => need(s, `« ${s} » n’est pas un nombre`))

function Field({ label, value, set, placeholder }: { label: string; value: string; set(v: string): void; placeholder?: string }) {
  return <label>{label}<input aria-label={label} autoCapitalize="off" value={value} placeholder={placeholder} onChange={(e) => set(e.target.value)} /></label>
}
function Area({ label, value, set, placeholder }: { label: string; value: string; set(v: string): void; placeholder: string }) {
  return <label className="area">{label}<textarea aria-label={label} rows={4} value={value} placeholder={placeholder} onChange={(e) => set(e.target.value)} /></label>
}

export function EquationForm({ run, stale }: Props) {
  const [mode, setMode] = useState<'one' | 'system'>('one')
  const [eq, setEq] = useState('')
  const [a, setA] = useState('-100')
  const [b, setB] = useState('100')
  const [system, setSystem] = useState('')
  return (
    <>
      <h2>Équations</h2>
      <label>Type<select aria-label="Type" value={mode} onChange={(e) => { setMode(e.target.value as 'one' | 'system'); stale() }}>
        <option value="one">Une équation à une inconnue x</option>
        <option value="system">Système linéaire</option>
      </select></label>
      {mode === 'one' ? (
        <>
          <Field label="Équation" value={eq} set={setEq} placeholder="x^2 - 5x + 6 = 0" />
          <div className="pair"><Field label="x de" value={a} set={setA} /><Field label="x à" value={b} set={setB} /></div>
          <p>Solutions réelles cherchées dans cet intervalle seulement. Angles en radians.</p>
        </>
      ) : (
        <>
          <Area label="Système" value={system} set={setSystem} placeholder={'2  1  5\n1 -1  1'} />
          <p>Une équation par ligne : les coefficients puis le second membre. L’exemple signifie 2x + y = 5 et x − y = 1.</p>
        </>
      )}
      <button type="button" onClick={() => run(() => {
        if (mode === 'system') {
          const m = parseMatrix(system, 'Système'), x = linearSystem(m)
          const names = x.length <= 3 ? ['x', 'y', 'z'] : x.map((_, i) => 'x' + (i + 1))
          const lines = m.map((r) => '  ' + r.slice(0, -1).map((v, i) => `${i ? '+ ' : ''}(${n6(v)})${names[i]}`).join(' ') + ` = ${n6(r[r.length - 1])}`)
          return { name: 'systeme', text: `SYSTÈME LINÉAIRE\n${lines.join('\n')}\nSolution : ${x.map((v, i) => `${names[i]} = ${n6(v)}`).join(' ; ')}` }
        }
        const lo = need(a, 'borne de départ'), hi = need(b, 'borne de fin')
        if (!eq.trim()) throw new Error('Saisissez une équation.')
        const roots = solve(eq, lo, hi)
        return { name: 'equation', text: `Équation : ${eq.trim()}\nIntervalle : [${n6(lo)} ; ${n6(hi)}]\n${roots.length ? roots.slice(0, 40).map((r, i) => `  x${i + 1} = ${n6(r)}`).join('\n') : '  Aucune solution réelle trouvée dans cet intervalle.'}` }
      })}>Résoudre</button>
    </>
  )
}

const OPERATIONS = { det: 'Déterminant de A', inv: 'Inverse de A', tr: 'Transposée de A', add: 'A + B', sub: 'A − B', mul: 'A × B' }

export function MatrixForm({ run, stale }: Props) {
  const [op, setOp] = useState<keyof typeof OPERATIONS>('det')
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const two = op === 'add' || op === 'sub' || op === 'mul'
  return (
    <>
      <h2>Matrices</h2>
      <label>Opération<select aria-label="Opération" value={op} onChange={(e) => { setOp(e.target.value as keyof typeof OPERATIONS); stale() }}>
        {Object.entries(OPERATIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select></label>
      <Area label="Matrice A" value={a} set={setA} placeholder={'1 2\n3 4'} />
      {two && <Area label="Matrice B" value={b} set={setB} placeholder={'5 6\n7 8'} />}
      <p>Une ligne par rangée, valeurs séparées par des espaces.</p>
      <button type="button" onClick={() => run(() => {
        const A = parseMatrix(a, 'A'), B = two ? parseMatrix(b, 'B') : A
        const result = op === 'det' ? n6(determinant(A)) : '\n' + showMatrix(op === 'inv' ? inverse(A) : op === 'tr' ? transpose(A) : op === 'mul' ? product(A, B) : sumMatrix(A, B, op === 'sub' ? -1 : 1))
        return { name: 'matrice', text: `A =\n${showMatrix(A)}${two ? `\nB =\n${showMatrix(B)}` : ''}\n${OPERATIONS[op]} : ${result}` }
      })}>Calculer</button>
    </>
  )
}

export function StatsForm({ run }: Props) {
  const [x, setX] = useState('')
  const [y, setY] = useState('')
  return (
    <>
      <h2>Statistiques</h2>
      <Area label="Valeurs x" value={x} set={setX} placeholder="12 15,5 9 14" />
      <Area label="Valeurs y" value={y} set={setY} placeholder="(facultatif, pour une régression linéaire)" />
      <p>Valeurs séparées par des espaces ou des retours à la ligne.</p>
      <button type="button" onClick={() => run(() => {
        const X = list(x), s = statistics(X)
        const lines = ['STATISTIQUES (x)', `  n = ${s.n} ; somme = ${n6(s.total)}`, `  moyenne = ${n6(s.mean)} ; médiane = ${n6(s.median)}`, `  min = ${n6(s.min)} ; max = ${n6(s.max)}`,
          `  écart-type (population) σ = ${n6(s.sigma)}`, `  écart-type (échantillon) s = ${s.s === undefined ? 'il faut 2 valeurs' : n6(s.s)}`]
        if (y.trim()) {
          const r = regression(X, list(y))
          lines.push('RÉGRESSION LINÉAIRE y = a·x + b', `  a = ${n6(r.a)} ; b = ${n6(r.b)} ; R² = ${n6(r.r2)}`)
        }
        return { name: 'statistiques', text: lines.join('\n') }
      })}>Calculer</button>
    </>
  )
}

export function IntegralForm({ run }: Props) {
  const [f, setF] = useState('')
  const [a, setA] = useState('0')
  const [b, setB] = useState('1')
  return (
    <>
      <h2>Intégrale et dérivée</h2>
      <Field label="f(x)" value={f} set={setF} placeholder="x^2 + 1" />
      <div className="pair"><Field label="de a" value={a} set={setA} /><Field label="à b" value={b} set={setB} /></div>
      <p>Calcul numérique (valeurs approchées, sans primitive littérale). Angles en radians.</p>
      <button type="button" onClick={() => run(() => {
        const g = compile(f), lo = need(a, 'borne a'), hi = need(b, 'borne b')
        const slope = (x: number) => { try { return n6(derivative(g, x)) } catch { return 'non définie' } }
        return { name: 'integrale', text: `f(x) = ${f.trim()}\n∫ de ${n6(lo)} à ${n6(hi)} f(x) dx ≈ ${n6(integrate(g, lo, hi))}\nf′(a) ≈ ${slope(lo)} ; f′(b) ≈ ${slope(hi)}` }
      })}>Calculer</button>
    </>
  )
}
