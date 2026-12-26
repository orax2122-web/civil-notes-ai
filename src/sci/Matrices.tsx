import { useState } from 'react'
import { ask, engineAvailable } from './engine'
import type { Step } from './linear'
import { OPERATIONS, compute, needsB, needsEngine, parseMatrix, plain, type MatrixResult, type Operation } from './matrix'
import { Actions, Levels, Steps, Table, type Level } from './ui'

const SIZES = [1, 2, 3, 4, 5, 6, 7, 8]
const empty = () => Array.from({ length: 8 }, () => Array<string>(8).fill(''))
export const matrixDraft = { op: 'det' as Operation, a: empty(), b: empty(), aRows: 3, aCols: 3, bRows: 3, bCols: 3 }
export type MatrixData = Pick<typeof matrixDraft, 'op' | 'a' | 'b' | 'aRows' | 'aCols' | 'bRows' | 'bCols'>

interface Eigen { pairs: { exact: string; approx: string; multiplicity: number; vectors: string[][] }[]; steps: Step[]; note: string; checks: string[] }
interface Qr { Q: string[][]; R: string[][]; steps: Step[]; checks: string[] }

interface Props { level: Level; setLevel(l: Level): void; onInsert?(t: string, drawing?: Blob): void; onSaved(data: MatrixData, lines: string[], summary: string): void }

export function Matrices({ level, setLevel, onInsert, onSaved }: Props) {
  const [state, setState] = useState(matrixDraft)
  const [result, setResult] = useState<MatrixResult | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const update = (patch: Partial<typeof matrixDraft>) => { Object.assign(matrixDraft, patch); setState({ ...matrixDraft }); setResult(null); setError(''); setMessage('') }
  const op = state.op
  // La colonne B d'un système a toujours autant de lignes que A.
  const bRows = op === 'solve' ? state.aRows : state.bRows, bCols = op === 'solve' ? 1 : state.bCols
  const cells = (name: 'a' | 'b') => state[name].slice(0, name === 'a' ? state.aRows : bRows).map((r) => r.slice(0, name === 'a' ? state.aCols : bCols))

  async function calculate() {
    setError(''); setResult(null); setMessage('')
    setBusy(true)
    try {
      const A = parseMatrix(cells('a'), 'Matrice A'), B = needsB(op) ? parseMatrix(cells('b'), 'Matrice B') : undefined
      let out: MatrixResult
      if (op === 'eigen') {
        const r = await ask<Eigen>('matrix', { op, a: plain(A) })
        out = {
          summary: r.pairs.map((p) => `λ ${p.exact ? '= ' + p.exact : '≈ ' + p.approx}`).join(' ; '),
          matrices: r.pairs.flatMap((p) => p.vectors.map((v, i) => ({ name: `Vecteur propre pour λ ≈ ${p.approx}${p.vectors.length > 1 ? ` (${i + 1})` : ''}`, rows: v.map((t) => [t]) }))),
          method: OPERATIONS.eigen, formula: `det(A − λI) = 0 puis (A − λI)v = 0. ${r.note} Les vecteurs sont approchés, mis à l’échelle pour que leur plus grande composante vaille 1.`,
          steps: r.steps, checks: r.checks,
        }
      } else if (op === 'qr') {
        const r = await ask<Qr>('matrix', { op, a: plain(A) })
        out = { summary: 'A = QR (valeurs approchées)', matrices: [{ name: 'Q', rows: r.Q }, { name: 'R', rows: r.R }], method: OPERATIONS.qr, formula: 'Procédé de Gram-Schmidt : Q a des colonnes orthonormées, R est triangulaire supérieure.', steps: r.steps, checks: r.checks }
      } else out = compute(op, A, B)
      setResult(out)
      const show = (name: string, m: string[][]) => `${name} = [${m.map((r) => r.join(' ')).join(' ; ')}]`
      onSaved({ op, a: state.a, b: state.b, aRows: state.aRows, aCols: state.aCols, bRows: state.bRows, bCols: state.bCols },
        [OPERATIONS[op], show('A', cells('a')), ...(needsB(op) ? [show('B', cells('b'))] : [])], out.summary)
    } catch (e) { setError((e as Error).message) }
    finally { setBusy(false) }
  }

  const answer = () => [result!.summary, ...result!.matrices.flatMap((m) => [`${m.name} :`, ...m.rows.map((r) => `[ ${r.join('   ')} ]`)])].join('\n')

  const grid = (name: 'a' | 'b', label: string) => {
    const rows = name === 'a' ? state.aRows : bRows, cols = name === 'a' ? state.aCols : bCols
    const size = (dim: 'Rows' | 'Cols', text: string, current: number) => (
      <select aria-label={`${text} de ${label}`} value={current} disabled={name === 'b' && op === 'solve'}
        onChange={(e) => update({ [name + dim]: +e.target.value } as Partial<typeof matrixDraft>)}>
        {SIZES.map((n) => <option key={n}>{n}</option>)}
      </select>
    )
    return (
      <fieldset className="sci-matrix">
        <legend>Matrice {label} : {size('Rows', 'Lignes', rows)} × {size('Cols', 'Colonnes', cols)}</legend>
        <div style={{ gridTemplateColumns: `repeat(${cols}, minmax(52px, 84px))` }}>
          {cells(name).flatMap((r, i) => r.map((v, j) => (
            <input key={`${i}-${j}`} aria-label={`${label} ligne ${i + 1} colonne ${j + 1}`} inputMode="text" autoComplete="off" value={v}
              onChange={(e) => update({ [name]: state[name].map((row, y) => (y === i ? row.map((c, x) => (x === j ? e.target.value : c)) : row)) } as Partial<typeof matrixDraft>)} />
          )))}
        </div>
      </fieldset>
    )
  }

  return (
    <>
      <div className="sci-row">
        <label>Opération
          <select aria-label="Opération" value={op} onChange={(e) => update({ op: e.target.value as Operation })}>
            {Object.entries(OPERATIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
      </div>
      {grid('a', 'A')}
      {needsB(op) && grid('b', 'B')}
      <small>Entiers, décimales (2,5) et fractions (3/4) acceptés.</small>
      {needsEngine(op) && !engineAvailable() && <p>Cette opération demande l’application en ligne ou installée.</p>}
      <div className="sci-row">
        <button className="primary" disabled={busy || (needsEngine(op) && !engineAvailable())} onClick={calculate}>Calculer</button>
        <button onClick={() => update({ a: empty(), b: empty() })}>Tout effacer</button>
      </div>
      {busy && <p role="status">Calcul en cours…</p>}
      {error && <p className="sci-error" role="alert">{error}</p>}
      {result && (
        <div className="sci-result" data-testid="sci-result">
          <Levels level={level} onChange={setLevel} />
          <h2>{result.summary}</h2>
          {result.matrices.map((m) => <div key={m.name}><b>{m.name}</b><Table rows={m.rows} /></div>)}
          {level >= 2 && <><h3>Méthode : {result.method}</h3><p>{result.formula}</p></>}
          {level === 3 && (
            <>
              <h3>Démonstration</h3>
              <Steps steps={result.steps} />
              {result.checks.length > 0 && <><h3>Vérification</h3>{result.checks.map((c) => <div key={c}>{c}</div>)}</>}
            </>
          )}
          <Actions text={answer} onInsert={onInsert} onNotice={setMessage} />
          {message && <p role="status">{message}</p>}
        </div>
      )}
    </>
  )
}
