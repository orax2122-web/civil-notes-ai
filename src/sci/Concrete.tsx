import { useState } from 'react'
import { NORMS, OPS, factorsFor, fieldsFor, solveConcrete, type Norm, type Op } from './concrete'
import type { AnalysisResult } from './analysis'
import { Actions, Levels, Steps, type Level } from './ui'

export interface ConcreteData { norm: Norm; op: Op; values: Record<string, string>; factors: Record<string, string> }
const savedNorm = () => {
  const n = typeof localStorage === 'undefined' ? null : localStorage.getItem('cn:norm')
  return n && n in NORMS ? (n as Norm) : null
}
export const concreteDraft: { data: ConcreteData | null } = { data: null }

interface Props { level: Level; setLevel(l: Level): void; onInsert?(t: string, drawing?: Blob): void; onSaved(data: ConcreteData, lines: string[], summary: string): void }

export function Concrete({ level, setLevel, onInsert, onSaved }: Props) {
  const [data, setData] = useState<ConcreteData | null>(() => concreteDraft.data ?? (savedNorm() ? { norm: savedNorm()!, op: 'design', values: {}, factors: {} } : null))
  const [result, setResult] = useState<AnalysisResult | null>(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const update = (next: ConcreteData) => { concreteDraft.data = next; setData(next); setResult(null); setError(''); setMessage('') }

  function choose(norm: Norm) {
    localStorage.setItem('cn:norm', norm)
    // Les valeurs ne sont pas reprises d'une norme à l'autre : leurs symboles et leurs nuances diffèrent.
    update({ norm, op: data?.op ?? 'design', values: {}, factors: {} })
  }

  if (!data) return (
    <>
      <h3>Choisis la norme de ton cours</h3>
      <div className="sci-grid" role="group" aria-label="Choix de la norme">
        {Object.entries(NORMS).map(([k, v]) => <button key={k} onClick={() => choose(k as Norm)}>{v.label}</button>)}
      </div>
      <p>Elle sera retenue pour la prochaine fois. Tu pourras la changer à tout moment.</p>
    </>
  )

  const picker = (
    <div className="sci-row">
      <label>Norme
        <select aria-label="Norme" value={data.norm} onChange={(e) => choose(e.target.value as Norm)}>
          {Object.entries(NORMS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
      </label>
        <label>Calcul
          <select aria-label="Calcul" value={data.op} onChange={(e) => update({ ...data, op: e.target.value as Op, values: {} })}>
            {Object.entries(OPS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
    </div>
  )

  const fields = fieldsFor(data.op, data.norm)
  const factors = factorsFor(data.norm)

  function calculate() {
    setError(''); setResult(null); setMessage('')
    try {
      const out = solveConcrete(data!.norm, data!.op, data!.values, data!.factors)
      setResult(out)
      const lines = [OPS[data!.op], `Norme : ${NORMS[data!.norm].label}`, ...fields.filter((f) => data!.values[f.key]).map((f) => `${f.label} : ${data!.values[f.key]}`)]
      onSaved(data!, lines, out.summary)
    } catch (e) { setError((e as Error).message) }
  }

  const answer = () => [`${OPS[data.op]} (${NORMS[data.norm].label})`, ...fields.filter((f) => data.values[f.key]).map((f) => `${f.label} : ${data.values[f.key]}`), result!.summary, ...result!.results].join('\n')

  return (
    <>
      {picker}
      <small>{NORMS[data.norm].edition}</small>
      <div className="sci-fields">
        {fields.map((f) => (
          <label key={f.key}>{f.label}{f.optional ? ' (facultatif)' : ''}
            <input inputMode="decimal" aria-label={f.label} placeholder={`ex. ${f.example}`} value={data.values[f.key] ?? ''}
              onChange={(e) => update({ ...data, values: { ...data.values, [f.key]: e.target.value } })} onKeyDown={(e) => e.key === 'Enter' && calculate()} />
          </label>
        ))}
      </div>
      {data.op !== 'loads' && (
        <details>
          <summary>Coefficients de la norme</summary>
          <div className="sci-fields">
            {factors.map((f) => (
              <label key={f.key}>{f.label}
                <input inputMode="decimal" aria-label={f.label} placeholder={String(f.example)} value={data.factors[f.key] ?? ''}
                  onChange={(e) => update({ ...data, factors: { ...data.factors, [f.key]: e.target.value } })} />
              </label>
            ))}
          </div>
        </details>
      )}
      <div className="sci-row">
        <button className="primary" onClick={calculate}>Calculer</button>
        <button onClick={() => update({ ...data, values: Object.fromEntries(fields.map((f) => [f.key, String(f.example)])) })}>Remplir avec un exemple</button>
        <button onClick={() => update({ ...data, values: {}, factors: {} })}>Tout effacer</button>
      </div>
      {error && <p className="sci-error" role="alert">{error}</p>}
      {result && (
        <div className="sci-result" data-testid="sci-result">
          <Levels level={level} onChange={setLevel} />
          <h2>{result.summary}</h2>
          {result.results.map((r, i) => <p className="sci-value" key={i}>{r}</p>)}
          <small>{result.note}</small>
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
