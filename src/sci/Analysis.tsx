import { useState } from 'react'
import { OPERATIONS, analyse, type AnalysisResult, type Group } from './analysis'
import { engineAvailable } from './engine'
import { Actions, Keys, Levels, Steps, type Level } from './ui'

const KEYS = ['x', 'y', 'z', 'n', 'i', '<', '>', '≤', '≥', '=', '+', '−', '×', '/', '(', ')', '^', '²', '√', 'sin(', 'cos(', 'tan(', 'ln(', 'log(', 'exp(', 'abs(', 'e', 'π', '∞', '!', ',']
const defaults = (op: string) => Object.fromEntries(OPERATIONS[op].fields.map((f) => [f.key, f.kind === 'choice' ? f.value : '']))
export interface AnalysisData { op: string; values: Record<string, string> }
export const analysisDraft: Record<Group, AnalysisData> = {
  derivatives: { op: 'derive', values: defaults('derive') },
  integrals: { op: 'definite', values: defaults('definite') },
  limits: { op: 'limit', values: defaults('limit') },
  algebra: { op: 'factor', values: defaults('factor') },
  complex: { op: 'forms', values: defaults('forms') },
  trigonometry: { op: 'value', values: defaults('value') },
}

interface Props { group: Group; level: Level; setLevel(l: Level): void; onInsert?(t: string, drawing?: Blob): void; onSaved(data: AnalysisData, lines: string[], summary: string): void }

export function Analysis({ group, level, setLevel, onInsert, onSaved }: Props) {
  const [state, setState] = useState(analysisDraft[group])
  const [result, setResult] = useState<AnalysisResult | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [focus, setFocus] = useState(() => OPERATIONS[analysisDraft[group].op].fields[0].key)
  const update = (patch: AnalysisData) => { analysisDraft[group] = patch; setState(patch); setResult(null); setError(''); setMessage('') }
  const set = (key: string, value: string) => update({ op: analysisDraft[group].op, values: { ...analysisDraft[group].values, [key]: value } })
  const fields = OPERATIONS[state.op].fields

  /** Une case laissée vide prend la valeur de l'exemple affiché en gris. */
  const filled = () => Object.fromEntries(fields.map((f) => [f.key, state.values[f.key]?.trim() || (f.key === 'f' || f.kind === 'optional' ? '' : f.value)]))

  async function calculate() {
    setError(''); setResult(null); setMessage('')
    setBusy(true)
    try {
      const values = filled()
      const out = await analyse(state.op, values)
      setResult(out)
      onSaved({ op: state.op, values }, [OPERATIONS[state.op].label, ...fields.map((f) => `${f.label} : ${values[f.key]}`)], out.summary)
    } catch (e) { setError((e as Error).message) }
    finally { setBusy(false) }
  }

  const answer = () => [OPERATIONS[state.op].label, ...fields.filter((f) => f.kind !== 'choice' && filled()[f.key]).map((f) => `${f.label} : ${filled()[f.key]}`), result!.summary, ...result!.results].join('\n')

  if (!engineAvailable()) return <p>Cette partie demande l’application en ligne ou installée (moteur de calcul).</p>
  return (
    <>
      <div className="sci-row">
        <label>Opération
          <select aria-label="Opération" value={state.op} onChange={(e) => { setFocus(OPERATIONS[e.target.value].fields[0].key); update({ op: e.target.value, values: { ...defaults(e.target.value), f: state.values.f ?? '' } }) }}>
            {Object.entries(OPERATIONS).filter(([, o]) => o.group === group).map(([k, o]) => <option key={k} value={k}>{o.label}</option>)}
          </select>
        </label>
      </div>
      <div className="sci-fields">
        {fields.map((f) => (
          <label key={f.key} className={f.key === 'f' ? 'wide' : ''}>{f.label}
            {f.kind === 'choice' ? (
              <select aria-label={f.label} value={state.values[f.key]} onChange={(e) => set(f.key, e.target.value)}>
                {f.options!.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
              </select>
            ) : (
              <input aria-label={f.label} autoCapitalize="off" autoCorrect="off" spellCheck={false} placeholder={f.key === 'f' ? `ex. ${f.value}` : f.value}
                value={state.values[f.key] ?? ''} onFocus={() => setFocus(f.key)} onChange={(e) => set(f.key, e.target.value)} onKeyDown={(e) => e.key === 'Enter' && calculate()} />
            )}
          </label>
        ))}
      </div>
      <Keys keys={KEYS} onPress={(k) => set(focus, (analysisDraft[group].values[focus] ?? '') + k)} onErase={() => set(focus, (analysisDraft[group].values[focus] ?? '').slice(0, -1))} />
      <small>{state.op === 'triangle' ? 'Remplissez exactement trois cases, dont au moins un côté.' : group === 'trigonometry' || group === 'algebra' || group === 'complex' ? 'Une case grise vide (sauf la première) reprend la valeur affichée.' : 'Une case grise vide reprend la valeur affichée. Les angles sont en radians.'}</small>
      <div className="sci-row">
        <button className="primary" disabled={busy} onClick={calculate}>Calculer</button>
        <button onClick={() => update({ op: state.op, values: defaults(state.op) })}>Tout effacer</button>
      </div>
      {busy && <p role="status">Calcul en cours… (quelques secondes, plus au premier usage)</p>}
      {error && <p className="sci-error" role="alert">{error}</p>}
      {result && (
        <div className="sci-result" data-testid="sci-result">
          <Levels level={level} onChange={setLevel} />
          <h2>{result.summary}</h2>
          {result.results.map((r, i) => <p className="sci-value" key={i}>{r}</p>)}
          {result.note && <small>{result.note}</small>}
          {level >= 2 && <><h3>Méthode : {result.method}</h3><p>{result.formula}</p></>}
          {level === 3 && (
            <>
              <h3>Démonstration</h3>
              {!result.detailed && <p>La démonstration pas à pas n’est pas disponible pour ce calcul : voici les étapes principales.</p>}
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
