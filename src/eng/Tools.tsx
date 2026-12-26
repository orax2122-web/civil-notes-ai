import { useState } from 'react'
import { EquationForm, IntegralForm, MatrixForm, StatsForm } from './AdvancedForms'
import { beamDiagram, graph } from './draw'
import { ContinuousForm, SectionForm, TrussForm, lastSection } from './StructureForms'
import { UNITS, beamReport, compile, convert, fmt, parseNumber, solveBeam, type Beam, type Load } from './math'

export type ToolKind = 'graph' | 'units' | 'beam' | 'equation' | 'matrix' | 'stats' | 'integral' | 'section' | 'continuous' | 'truss'
export interface Result { text?: string; image?: HTMLCanvasElement; name: string; maxScale?: number }
interface Props { kind: ToolKind; onInsert(r: Result, newPage: boolean): void; onClose(): void }

export function ToolDialog({ kind, onInsert, onClose }: Props) {
  const [result, setResult] = useState<Result | null>(null)
  const [error, setError] = useState('')
  const run = (fn: () => Result) => {
    try { setResult(fn()); setError('') }
    catch (e) { setResult(null); setError((e as Error).message) }
  }
  // Toute saisie modifiée efface l'aperçu : on n'insère jamais un résultat périmé.
  const stale = () => { setResult(null); setError('') }
  const Form = { graph: GraphForm, units: UnitsForm, beam: BeamForm, equation: EquationForm, matrix: MatrixForm, stats: StatsForm, integral: IntegralForm, section: SectionForm, continuous: ContinuousForm, truss: TrussForm }[kind]
  return (
    <div className="overlay">
      <div className="dialog wide" role="dialog" aria-modal="true" onInput={stale}>
        <Form run={run} stale={stale} />
        {error && <p className="error" role="alert">{error}</p>}
        {result?.image && <img className="preview" alt="Aperçu" src={result.image.toDataURL()} />}
        {result?.text && <pre data-testid="report">{result.text}</pre>}
        <div className="actions">
          <button type="button" onClick={onClose}>Fermer</button>
          {result && <button type="button" onClick={() => onInsert(result, true)}>Nouvelle page</button>}
          {result && <button type="button" className="primary" onClick={() => onInsert(result, false)}>Insérer dans la page</button>}
        </div>
      </div>
    </div>
  )
}

type Run = (fn: () => Result) => void
const need = (s: string, label: string) => {
  const v = parseNumber(s)
  if (v === undefined) throw new Error(`Donnée insuffisante : ${label}.`)
  return v
}

function GraphForm({ run }: { run: Run }) {
  const [f, setF] = useState(['x^2 - 4', '', ''])
  const [r, setR] = useState({ x0: '-5', x1: '5', y0: '', y1: '' })
  const field = (key: keyof typeof r, label: string) => <label>{label}<input inputMode="text" aria-label={label} value={r[key]} onChange={(e) => setR({ ...r, [key]: e.target.value })} /></label>
  return (
    <>
      <h2>Graphique de fonctions</h2>
      {f.map((v, i) => <label key={i}>y{i + 1} =<input aria-label={`Fonction ${i + 1}`} value={v} placeholder={i ? '(facultatif)' : ''} autoCapitalize="off" onChange={(e) => setF(f.map((x, j) => (j === i ? e.target.value : x)))} /></label>)}
      <p>Exemples : 2x+1, sin(x), sqrt(x), exp(-x)*cos(3x), ln(x). Angles en radians.</p>
      <div className="pair">{field('x0', 'x min')}{field('x1', 'x max')}{field('y0', 'y min (auto)')}{field('y1', 'y max (auto)')}</div>
      <button type="button" onClick={() => run(() => {
        const list = f.filter((s) => s.trim()).map((s) => ({ label: s.trim(), f: compile(s) }))
        if (!list.length) throw new Error('Saisissez au moins une fonction.')
        return { name: 'graphique', image: graph(list, need(r.x0, 'x min'), need(r.x1, 'x max'), parseNumber(r.y0), parseNumber(r.y1)) }
      })}>Tracer</button>
    </>
  )
}

function UnitsForm({ run, stale }: { run: Run; stale(): void }) {
  const [cat, setCat] = useState('Contrainte / pression')
  const names = Object.keys(UNITS[cat])
  const [from, setFrom] = useState('MPa')
  const [to, setTo] = useState('psi')
  const [value, setValue] = useState('')
  const select = (label: string, v: string, set: (s: string) => void) => (
    <label>{label}<select aria-label={label} value={v} onChange={(e) => { set(e.target.value); stale() }}>{names.map((u) => <option key={u}>{u}</option>)}</select></label>
  )
  return (
    <>
      <h2>Conversion d’unités</h2>
      <label>Grandeur<select aria-label="Grandeur" value={cat} onChange={(e) => { const c = e.target.value, u = Object.keys(UNITS[c]); setCat(c); setFrom(u[0]); setTo(u[1]); stale() }}>{Object.keys(UNITS).map((c) => <option key={c}>{c}</option>)}</select></label>
      <label>Valeur<input inputMode="decimal" aria-label="Valeur" value={value} onChange={(e) => setValue(e.target.value)} /></label>
      {select('De', from, setFrom)}{select('Vers', to, setTo)}
      <button type="button" onClick={() => run(() => {
        const v = need(value, 'saisissez la valeur à convertir')
        return { name: 'conversion', text: `${fmt(v, 7)} ${from} = ${fmt(convert(cat, v, from, to), 7)} ${to}` }
      })}>Convertir</button>
    </>
  )
}

const KINDS = { point: 'Force ponctuelle (kN)', uniform: 'Charge répartie (kN/m)', moment: 'Couple (kN·m)' } as const
interface Row { kind: Load['kind']; value: string; a: string; b: string }

function BeamForm({ run, stale }: { run: Run; stale(): void }) {
  const [type, setType] = useState<Beam['type']>('simple')
  const [L, setL] = useState('')
  const [E, setE] = useState('')
  const [I, setI] = useState('')
  const [rows, setRows] = useState<Row[]>([{ kind: 'uniform', value: '', a: '0', b: '' }])
  const edit = (i: number, patch: Partial<Row>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  return (
    <>
      <h2>Calcul de poutre isostatique</h2>
      <label>Appuis<select aria-label="Appuis" value={type} onChange={(e) => { setType(e.target.value as Beam['type']); stale() }}>
        <option value="simple">Deux appuis simples (A et B)</option>
        <option value="cantilever">Console encastrée à gauche</option>
      </select></label>
      <label>Portée L (m)<input inputMode="decimal" aria-label="Portée" value={L} onChange={(e) => setL(e.target.value)} /></label>
      {rows.map((r, i) => (
        <fieldset key={i}>
          <select aria-label={`Type de charge ${i + 1}`} value={r.kind} onChange={(e) => { edit(i, { kind: e.target.value as Load['kind'] }); stale() }}>
            {Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <input inputMode="decimal" aria-label={`Valeur ${i + 1}`} placeholder="valeur" value={r.value} onChange={(e) => edit(i, { value: e.target.value })} />
          <input inputMode="decimal" aria-label={`Position ${i + 1}`} placeholder={r.kind === 'uniform' ? 'début (m)' : 'position (m)'} value={r.a} onChange={(e) => edit(i, { a: e.target.value })} />
          {r.kind === 'uniform' && <input inputMode="decimal" aria-label={`Fin ${i + 1}`} placeholder="fin (m)" value={r.b} onChange={(e) => edit(i, { b: e.target.value })} />}
          <button type="button" aria-label={`Retirer la charge ${i + 1}`} onClick={() => { setRows(rows.filter((_, j) => j !== i)); stale() }}>✕</button>
        </fieldset>
      ))}
      <button type="button" onClick={() => { setRows([...rows, { kind: 'point', value: '', a: '', b: '' }]); stale() }}>+ Charge</button>
      <p>Charges positives vers le bas, couples positifs antihoraires. E et I sont nécessaires seulement pour la flèche (acier : E ≈ 210 GPa).</p>
      <div className="pair">
        <label>E (GPa)<input inputMode="decimal" aria-label="Module E" value={E} onChange={(e) => setE(e.target.value)} /></label>
        <label>I (cm⁴)<input inputMode="decimal" aria-label="Inertie I" value={I} onChange={(e) => setI(e.target.value)} /></label>
      </div>
      {lastSection.I > 0 && <button type="button" onClick={() => { setI(String(+lastSection.I.toPrecision(5))); stale() }}>Utiliser I = {fmt(lastSection.I)} cm⁴ (dernière section)</button>}
      <button type="button" onClick={() => run(() => {
        const beam: Beam = {
          type, L: need(L, 'saisissez la portée L'), E: parseNumber(E), I: parseNumber(I),
          loads: rows.map((r, i) => ({ kind: r.kind, value: need(r.value, `valeur de la charge ${i + 1}`), a: need(r.a, `position de la charge ${i + 1}`), b: r.kind === 'uniform' ? need(r.b, `fin de la charge ${i + 1}`) : 0 }) as Load),
        }
        const s = solveBeam(beam)
        return { name: 'poutre', image: beamDiagram(beam, s), text: beamReport(beam, s) }
      })}>Calculer</button>
    </>
  )
}
