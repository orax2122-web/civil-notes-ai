import { useEffect, useState, useRef, type PointerEvent } from 'react'
import { allHistory, deleteHistory, putHistory } from '../db'
import { uid } from '../model'
import type { ToolKind } from '../eng/Tools'
import { engineAvailable } from './engine'
import { METHODS, solveLinear, type Method, type Solved } from './linear'
import { solveNonlinear } from './nonlinear'
import { NotLinear } from './parse'
import { Equations, equationDraft } from './Equations'
import { Matrices, matrixDraft, type MatrixData } from './Matrices'
import { version } from '../../package.json'
import { Formulas } from './Formulas'
import { Sheets, sheetDrafts, type SheetData } from './Sheets'
import { SHEETS, type SheetGroup } from './sheets'
import { Concrete, concreteDraft, type ConcreteData } from './Concrete'
import { Analysis, analysisDraft, type AnalysisData } from './Analysis'
import { OPERATIONS as ANALYSIS, type Group } from './analysis'
import { Actions, Frac, Keys, Levels, Steps, Table, type Level } from './ui'

interface Entry { id: string; at: number; equations: string[]; kind: 'linear' | 'nonlinear' | 'equation' | 'matrix' | 'analysis' | 'concrete' | 'sheet'; method: string; summary: string; data?: MatrixData | AnalysisData | ConcreteData | SheetData }
type Section = 'systems' | 'equations' | 'matrices' | Group | 'concrete' | SheetGroup | 'home' | 'formulas' | 'history'
type Result = { kind: 'linear'; value: Solved } | { kind: 'nonlinear'; value: Awaited<ReturnType<typeof solveNonlinear>> }

const EXAMPLES = ['2x + 3y = 12', '4x − y = 5', 'x + y + z = 6', '', '']
const num = (v: number) => v.toLocaleString('fr-FR', { maximumSignificantDigits: 10 }).replace('-', '−')
const KEYS = ['x', 'y', 'z', 't', 'u', '=', '+', '−', '×', '/', '(', ')', '^', '²', '√', 'sin(', 'cos(', 'ln(', 'e', 'π', ',']

// Le brouillon survit à la fermeture du module.
const draft = { section: 'home' as Section, n: 2, lines: ['', '', '', '', ''], method: 'gauss' as Method, level: 2 as Level }

interface Props {
  onClose(): void
  onTool(kind: ToolKind): void
  onCalculator(): void
  onInsert?(text: string, drawing?: Blob): void
  onSheet(pages: Blob[]): Promise<void>
  /** Ouverture directe d'une page demandée par le ruban. */
  request?: { section: 'formulas'; at: number } | null
}

/** Place et taille de la fenêtre, gardées d'une ouverture à l'autre. */
const windowState = { size: '' as '' | 'mini' | 'full', left: false, pos: null as { x: number; y: number } | null }

/** Le menu, par famille. Les outils à dessin (poutres…) gardent leur propre fenêtre. */
const TOOLS: Record<string, true> = { beam: true, continuous: true, truss: true, section: true, stats: true, graph: true, units: true }
const MENU: [string, [string, string, string][]][] = [
  ['Aide-mémoire', [['formulas', '📚', 'Formulaire']]],
  ['Calcul', [['calculator', '🧮', 'Calculatrice'], ['systems', '🔗', 'Systèmes d’équations'], ['equations', '🟰', 'Équations'], ['matrices', '🔢', 'Matrices'], ['algebra', '✖️', 'Algèbre'], ['complex', 'ℂ', 'Nombres complexes'], ['trigonometry', '📐', 'Trigonométrie']]],
  ['Analyse', [['derivatives', '∂', 'Dérivées'], ['integrals', '∫', 'Intégrales'], ['limits', '∞', 'Limites et séries']]],
  ['Génie civil', [['concrete', '🏗️', 'Béton armé'], ['beam', '➖', 'Poutre'], ['continuous', '🌉', 'Poutre hyperstatique'], ['frames', '⛩️', 'Portiques'], ['truss', '🔺', 'Treillis'], ['section', '▭', 'Sections'], ['materials', '🧱', 'Résistance des matériaux'], ['hydraulics', '💧', 'Hydraulique'], ['soils', '⛰️', 'Géotechnique']]],
  ['Données et tracés', [['proba', '🎲', 'Probabilités et suites'], ['stats', '📊', 'Statistiques'], ['graph', '📈', 'Graphiques'], ['units', '📏', 'Conversions']]],
]
const titleOf = (section: string) => MENU.flatMap(([, items]) => items).find(([id]) => id === section)?.[2] ?? 'Historique'

export function SciModule({ onClose, onTool, onCalculator, onInsert, onSheet, request }: Props) {
  const [state, setState] = useState(draft)
  const update = (patch: Partial<typeof draft>) => { Object.assign(draft, patch); setState({ ...draft }) }
  const section = state.section, setSection = (s: Section) => update({ section: s })
  const setLevel = (level: Level) => update({ level })
  const [result, setResult] = useState<Result | null>(null)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [entries, setEntries] = useState<Entry[]>([])
  const [focus, setFocus] = useState(0)
  const [win, setWin] = useState(windowState)
  const place = (patch: Partial<typeof windowState>) => { Object.assign(windowState, patch); setWin({ ...windowState }) }
  const grip = useRef<{ dx: number; dy: number } | null>(null)
  // La fenêtre se déplace en tirant son titre.
  function startDrag(e: PointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest('button') || win.size === 'full') return
    const box = e.currentTarget.parentElement!
    grip.current = { dx: e.clientX - box.offsetLeft, dy: e.clientY - box.offsetTop }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function drag(e: PointerEvent<HTMLDivElement>) {
    if (!grip.current) return
    const box = e.currentTarget.parentElement!, area = box.parentElement!
    const clamp = (v: number, max: number) => Math.max(0, Math.min(v, Math.max(0, max)))
    place({ pos: { x: clamp(e.clientX - grip.current.dx, area.clientWidth - box.offsetWidth), y: clamp(e.clientY - grip.current.dy, area.clientHeight - 56) } })
  }
  const endDrag = () => { grip.current = null }

  const refresh = () => allHistory<Entry>().then((list) => setEntries(list.sort((a, b) => b.at - a.at)), () => {})
  useEffect(() => { refresh() }, [])
  useEffect(() => { if (request) { update({ section: request.section }); if (windowState.size === 'mini') place({ size: '' }) } }, [request])

  const lines = state.lines.slice(0, state.n)
  const edit = (i: number, value: string) => { update({ lines: state.lines.map((l, k) => (k === i ? value : l)) }); setResult(null); setError('') }

  async function remember(kind: Entry['kind'], method: string, summary: string, equations = lines, data?: MatrixData | AnalysisData | ConcreteData | SheetData) {
    const all = await allHistory<Entry>().catch(() => [] as Entry[])
    const same = all.find((e) => e.kind === kind && e.method === method && e.equations.join('\n') === equations.join('\n'))
    await putHistory({ id: same?.id ?? uid(), at: Date.now(), equations, kind, method, summary, data } satisfies Entry).then(refresh, () => {})
  }

  function reuse(e: Entry) {
    if (e.kind === 'equation') { equationDraft.equation = e.equations[0]; setSection('equations') }
    else if (e.kind === 'matrix' && e.data) { Object.assign(matrixDraft, e.data as MatrixData); setSection('matrices') }
    else if (e.kind === 'sheet' && e.data) {
      const data = e.data as SheetData, group = SHEETS[data.id].group
      sheetDrafts[group] = data
      setSection(group)
    }
    else if (e.kind === 'concrete' && e.data) { concreteDraft.data = e.data as ConcreteData; setSection('concrete') }
    else if (e.kind === 'analysis' && e.data) {
      const data = e.data as AnalysisData, group = ANALYSIS[data.op].group
      analysisDraft[group] = data
      setSection(group)
    }
    else {
      update({ section: 'systems', n: Math.min(5, Math.max(2, e.equations.length)), lines: [...e.equations, '', '', '', '', ''].slice(0, 5), method: (Object.keys(METHODS) as Method[]).find((k) => METHODS[k] === e.method) ?? state.method })
      setResult(null); setError('')
    }
  }

  async function solve() {
    setError(''); setResult(null)
    try {
      let value: Solved
      try { value = solveLinear(lines, state.method) }
      catch (e) {
        if (!(e instanceof NotLinear)) throw e
        setBusy('Système non linéaire : démarrage du moteur (quelques secondes, plus au premier usage)…')
        const out = await solveNonlinear(lines)
        setResult({ kind: 'nonlinear', value: out })
        await remember('nonlinear', 'Newton-Raphson', `${out.solutions.length} solution(s) trouvée(s)`)
        return
      }
      setResult({ kind: 'linear', value })
      await remember('linear', value.method, value.values.length ? value.values.map((v) => `${v.name} = ${v.exact}`).join(' ; ') : value.summary)
    } catch (e) { setError((e as Error).message) }
    finally { setBusy('') }
  }

  const answer = () => !result ? '' : result.kind === 'linear'
    ? [...lines, '', result.value.summary, ...result.value.values.map((v) => `${v.name} = ${v.exact}${v.approx ? ` ≈ ${v.approx}` : ''}`)].join('\n')
    : [...lines, '', 'Solutions numériques (approchées) :', ...result.value.solutions.map((s) => result.value.variables.map((v, i) => `${v} ≈ ${num(s.x[i])}`).join(' ; '))].join('\n')


  return (
    <div className={`sci-module ${win.size} ${win.left ? 'left' : ''}`} data-testid="sci" style={win.pos && win.size !== 'full' ? { left: win.pos.x, top: win.pos.y, right: 'auto', bottom: 'auto' } : undefined}>
      <div className="sci-head" onPointerDown={startDrag} onPointerMove={drag} onPointerUp={endDrag} onPointerCancel={endDrag}>
        <h1>Calculatrice scientifique</h1>
        <button aria-label="Changer de côté" title="Changer de côté" onClick={() => place({ left: !win.left, pos: null })}>⇆</button>
        <button aria-label={win.size === 'mini' ? 'Rouvrir' : 'Réduire'} title="Réduire" onClick={() => place({ size: win.size === 'mini' ? '' : 'mini' })}>{win.size === 'mini' ? '▴' : '▁'}</button>
        <button aria-label={win.size === 'full' ? 'Revenir à la fenêtre' : 'Agrandir'} title="Agrandir" onClick={() => place({ size: win.size === 'full' ? '' : 'full' })}>{win.size === 'full' ? '❐' : '⤢'}</button>
        <button onClick={onClose}>Fermer</button>
      </div>
      {section === 'home' ? (
        <nav aria-label="Menu de la calculatrice">
          {MENU.map(([family, items]) => (
            <section key={family} className="sci-family">
              <h2>{family}</h2>
              <div className="sci-cards">
                {items.map(([id, icon, label]) => (
                  <button key={id} aria-label={label} onClick={() => (id === 'calculator' ? onCalculator() : id in TOOLS ? onTool(id as ToolKind) : setSection(id as Section))}>
                    <span aria-hidden="true">{icon}</span>{label}
                  </button>
                ))}
              </div>
            </section>
          ))}
          <button className="sci-wide" onClick={() => setSection('history')}>🕘 Historique ({entries.length})</button>
        </nav>
      ) : (
        <div className="sci-nav">
          <button onClick={() => setSection('home')}>‹ Menu</button>
          <b>{titleOf(section)}</b>
          <button aria-pressed={section === 'history'} onClick={() => setSection('history')}>Historique ({entries.length})</button>
        </div>
      )}

      {(section === 'derivatives' || section === 'integrals' || section === 'limits' || section === 'algebra' || section === 'complex' || section === 'trigonometry') && (
        <Analysis key={section} group={section} level={state.level} setLevel={setLevel} onInsert={onInsert} onSaved={(data, l, summary) => remember('analysis', l[0], summary, l, data)} />
      )}
      {section === 'concrete' && <Concrete level={state.level} setLevel={setLevel} onInsert={onInsert} onSaved={(data, l, summary) => remember('concrete', l[0], summary, l, data)} />}
      {(section === 'materials' || section === 'frames' || section === 'hydraulics' || section === 'soils' || section === 'proba') && (
        <Sheets key={section} group={section} level={state.level} setLevel={setLevel} onInsert={onInsert} onSaved={(data, l, summary) => remember('sheet', l[0], summary, l, data)} />
      )}
      {section === 'formulas' && <Formulas onInsert={onInsert} onSheet={onSheet} />}
      {section === 'equations' && <Equations level={state.level} setLevel={setLevel} onInsert={onInsert} onSaved={(q, summary) => remember('equation', 'Équation', summary, [q])} />}
      {section === 'matrices' && <Matrices level={state.level} setLevel={setLevel} onInsert={onInsert} onSaved={(data, l, summary) => remember('matrix', l[0], summary, l, data)} />}

      {section === 'systems' && (
        <>
          <div className="sci-row">
            <label>Nombre d’inconnues
              <select aria-label="Nombre d’inconnues" value={state.n} onChange={(e) => { update({ n: +e.target.value }); setResult(null); setFocus(0) }}>
                {[2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}
              </select>
            </label>
            <label>Méthode
              <select aria-label="Méthode" value={state.method} onChange={(e) => { update({ method: e.target.value as Method }); setResult(null) }}>
                {Object.entries(METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
          </div>
          {lines.map((l, i) => (
            <label key={i} className="sci-equation">({i + 1})
              <input aria-label={`Équation ${i + 1}`} autoCapitalize="off" autoCorrect="off" spellCheck={false} placeholder={EXAMPLES[i] ? `ex. ${EXAMPLES[i]}` : ''}
                value={l} onFocus={() => setFocus(i)} onChange={(e) => edit(i, e.target.value)} onKeyDown={(e) => e.key === 'Enter' && solve()} />
            </label>
          ))}
          <Keys keys={KEYS} onPress={(k) => edit(focus, draft.lines[focus] + k)} onErase={() => edit(focus, draft.lines[focus].slice(0, -1))} />
          <div className="sci-row">
            <button className="primary" disabled={!!busy} onClick={solve}>Résoudre</button>
            <button onClick={() => { update({ lines: ['', '', '', '', ''] }); setResult(null); setError('') }}>Tout effacer</button>
          </div>
          {busy && <p role="status">{busy}</p>}
          {error && <p className="sci-error" role="alert">{error}</p>}

          {result && (
            <div className="sci-result" data-testid="sci-result">
              <Levels level={state.level} onChange={setLevel} />
              {result.kind === 'linear' ? (
                <>
                  <h2>{result.value.summary}</h2>
                  {result.value.values.map((v) => (
                    <p className="sci-value" key={v.name}>{v.name} = <Frac value={v.exact} />{v.approx && <small> ≈ {v.approx}</small>}</p>
                  ))}
                  {result.value.values.length > 0 && <small>Valeurs exactes{result.value.values.some((v) => v.approx) ? ' ; « ≈ » indique une valeur arrondie' : ''}.</small>}
                  {state.level >= 2 && <><h3>Méthode : {result.value.method}</h3><p>{result.value.formula}</p></>}
                  {state.level === 3 && (
                    <>
                      <h3>Démonstration</h3>
                      <Steps steps={result.value.steps} />
                      {result.value.checks.length > 0 && <><h3>Vérification</h3>{result.value.checks.map((c) => <div key={c}>{c}</div>)}</>}
                    </>
                  )}
                </>
              ) : (
                <>
                  <h2>{result.value.solutions.length ? `${result.value.solutions.length} solution(s) trouvée(s), approchées` : 'Aucune solution trouvée'}</h2>
                  {result.value.solutions.map((s, k) => (
                    <p className="sci-value" key={k}>{result.value.variables.map((v, i) => `${v} ≈ ${num(s.x[i])}`).join('   ;   ')}</p>
                  ))}
                  <small>Recherche numérique depuis {result.value.starts} points de départ : d’autres solutions peuvent exister, et ne rien trouver ne prouve pas qu’il n’y en a pas. Les angles sont en radians.</small>
                  {state.level >= 2 && <><h3>Méthode : Newton-Raphson multidimensionnel amorti</h3><p>X(k+1) = X(k) − λ · J(X(k))⁻¹ · F(X(k)), où J est la matrice jacobienne et λ ≤ 1 l’amortissement.</p></>}
                  {state.level === 3 && (
                    <>
                      <h3>Système F(X) = 0</h3>
                      {result.value.equations.map((e, i) => <div key={i}>{e}</div>)}
                      <h3>Matrice jacobienne</h3>
                      <Table rows={result.value.jacobian} />
                      {result.value.solutions.map((s, k) => (
                        <div key={k}>
                          <h3>Itérations vers la solution {k + 1}</h3>
                          <div className="matrix"><table>
                            <thead><tr><th>k</th>{result.value.variables.map((v) => <th key={v}>{v}</th>)}<th>erreur</th></tr></thead>
                            <tbody>{s.trace.map((t) => <tr key={t.k}><td>{t.k}</td>{t.x.map((v, i) => <td key={i}>{num(v)}</td>)}<td>{t.error.toExponential(1)}</td></tr>)}</tbody>
                          </table></div>
                          <div>Vérification : plus grand écart entre les deux membres = {s.residual.toExponential(1)} ✓</div>
                        </div>
                      ))}
                    </>
                  )}
                </>
              )}
              <Actions text={answer} onInsert={onInsert} onNotice={setNotice} />
              {notice && <p role="status">{notice}</p>}
            </div>
          )}
          {!engineAvailable() && <p><small>Ici, seuls les systèmes linéaires sont disponibles. Les systèmes non linéaires demandent l’application en ligne ou installée.</small></p>}
        </>
      )}

      {section === 'history' && (
        entries.length === 0 ? <p>Aucun calcul enregistré pour l’instant.</p> : (
          <ul className="sci-history">
            {entries.map((e) => (
              <li key={e.id}>
                <div>{e.equations.map((q, i) => <div key={i}>{q}</div>)}<b>{e.summary}</b><small> {e.method} · {new Date(e.at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</small></div>
                <button onClick={() => reuse(e)}>Reprendre</button>
                <button aria-label="Supprimer ce calcul" onClick={() => deleteHistory(e.id).then(refresh)}>🗑</button>
              </li>
            ))}
          </ul>
        )
      )}
      <p><small>Version {version}</small></p>
    </div>
  )
}
