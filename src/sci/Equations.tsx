import { useState } from 'react'
import { solveEquation, type EquationResult } from './equation'
import { engineAvailable } from './engine'
import { Actions, Keys, Levels, Steps, type Level } from './ui'

const KEYS = ['x', '=', '+', '−', '×', '/', '(', ')', '^', '²', '√', 'sin(', 'cos(', 'tan(', 'ln(', 'log(', 'exp(', 'abs(', 'e', 'i', 'π', ',']
export const equationDraft = { equation: '', domain: 'real' as 'real' | 'complex', low: '−20', high: '20' }

interface Props { level: Level; setLevel(l: Level): void; onInsert?(t: string, drawing?: Blob): void; onSaved(equation: string, summary: string): void }

export function Equations({ level, setLevel, onInsert, onSaved }: Props) {
  const [state, setState] = useState(equationDraft)
  const [result, setResult] = useState<EquationResult | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const update = (patch: Partial<typeof equationDraft>) => { Object.assign(equationDraft, patch); setState({ ...equationDraft }); setResult(null); setError(''); setMessage('') }
  const bound = (s: string) => Number(s.trim().replace('−', '-').replace(',', '.'))

  async function solve() {
    setError(''); setResult(null); setMessage('')
    const low = bound(state.low), high = bound(state.high)
    if (!Number.isFinite(low) || !Number.isFinite(high) || high <= low) return setError('Intervalle de recherche non valide.')
    setBusy(true)
    try {
      const out = await solveEquation(state.equation, state.domain, low, high)
      setResult(out)
      onSaved(state.equation, out.solutions.length ? out.solutions.map((s) => `${out.variable} ${s.exact ? '= ' + s.exact : '≈ ' + s.approx}`).join(' ; ') : out.general.join(' ; ') || out.summary)
    } catch (e) { setError((e as Error).message) }
    finally { setBusy(false) }
  }

  const value = (s: EquationResult['solutions'][number]) => [
    result!.variable, s.exact ? ` = ${s.exact}` : '', s.approx ? ` ≈ ${s.approx}` : '', s.multiplicity > 1 ? `  (racine de multiplicité ${s.multiplicity})` : '',
  ].join('')
  const answer = () => [state.equation, result!.summary, ...result!.general, ...result!.solutions.map(value)].join('\n')

  if (!engineAvailable()) return <p>La résolution d’équations demande l’application en ligne ou installée (moteur de calcul).</p>
  return (
    <>
      <label className="sci-equation">
        <input aria-label="Équation à résoudre" autoCapitalize="off" autoCorrect="off" spellCheck={false} placeholder="ex. x^2 − 5x + 6 = 0"
          value={state.equation} onChange={(e) => update({ equation: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && solve()} />
      </label>
      <Keys keys={KEYS} onPress={(k) => update({ equation: equationDraft.equation + k })} onErase={() => update({ equation: equationDraft.equation.slice(0, -1) })} />
      <div className="sci-row">
        <label>Solutions
          <select aria-label="Domaine des solutions" value={state.domain} onChange={(e) => update({ domain: e.target.value as 'real' | 'complex' })}>
            <option value="real">réelles</option>
            <option value="complex">réelles et complexes</option>
          </select>
        </label>
        <label className="sci-bound">Recherche numérique de <input aria-label="Borne basse" value={state.low} onChange={(e) => update({ low: e.target.value })} /></label>
        <label className="sci-bound">à <input aria-label="Borne haute" value={state.high} onChange={(e) => update({ high: e.target.value })} /></label>
      </div>
      <div className="sci-row">
        <button className="primary" disabled={busy} onClick={solve}>Résoudre</button>
        <button onClick={() => update({ equation: '' })}>Tout effacer</button>
      </div>
      {busy && <p role="status">Calcul en cours… (quelques secondes, plus au premier usage)</p>}
      {error && <p className="sci-error" role="alert">{error}</p>}
      {result && (
        <div className="sci-result" data-testid="sci-result">
          <Levels level={level} onChange={setLevel} />
          <h2>{result.summary}</h2>
          {result.general.map((g) => <p className="sci-value" key={g}>{g}</p>)}
          {result.solutions.map((s, i) => <p className="sci-value" key={i}>{value(s)}</p>)}
          {result.note && <small>{result.note}</small>}
          {level >= 2 && (
            <>
              <h3>Méthode : {result.method}</h3>
              <p>Type d’équation : {result.type}{result.degree ? `, degré ${result.degree}` : ''}.{result.excluded.length > 0 && ` Valeurs interdites : ${result.excluded.join(', ')}.`}</p>
            </>
          )}
          {level === 3 && (
            <>
              <h3>Démonstration</h3>
              {!result.detailed && <p>Les transformations détaillées ne sont pas disponibles pour ce type d’équation : voici le résultat du calcul et sa vérification.</p>}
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
