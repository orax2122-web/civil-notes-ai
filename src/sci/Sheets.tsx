import { useState } from 'react'
import { SHEETS, fmt, solveSheet, type SheetGroup, type SheetResult } from './sheets'
import type { FrameData } from './frame'
import { Actions, Levels, Steps, type Level } from './ui'

export interface SheetData { id: string; values: Record<string, string> }
const first = (g: SheetGroup) => Object.keys(SHEETS).find((k) => SHEETS[k].group === g)!
export const sheetDrafts: Partial<Record<SheetGroup, SheetData>> = {}

/** Schéma du portique avec le diagramme choisi, tracé perpendiculairement aux barres. */
function Diagrams({ data }: { data: FrameData }) {
  const [kind, setKind] = useState<'M' | 'V' | 'N'>('M')
  const xs = data.nodes.map((p) => p[0]), ys = data.nodes.map((p) => p[1])
  const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 1)
  const pad = span * 0.3, S = 600 / (span + 2 * pad)
  const X = (x: number) => (x - Math.min(...xs) + pad) * S, Y = (y: number) => (Math.max(...ys) - y + pad) * S
  const values = data.members.map((m) => Array.from({ length: 21 }, (_, i) => {
    const x = (i / 20) * m.L
    return kind === 'M' ? m.M0 + m.V0 * x + (m.wy * x * x) / 2 : kind === 'V' ? m.V0 + m.wy * x : m.N0 - m.wx * x
  }))
  const scale = (span * 0.2) / Math.max(1e-9, ...values.flat().map(Math.abs))
  return (
    <div className="sci-diagrams">
      <div className="sci-levels" role="group" aria-label="Diagramme">
        {(['M', 'V', 'N'] as const).map((k) => <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>Diagramme {k}</button>)}
      </div>
      <svg viewBox={`0 0 ${(Math.max(...xs) - Math.min(...xs) + 2 * pad) * S} ${(Math.max(...ys) - Math.min(...ys) + 2 * pad) * S}`} role="img" aria-label={`Diagramme ${kind}`}>
        {data.members.map((m, i) => {
          const [x0, y0] = data.nodes[m.a], [x1, y1] = data.nodes[m.b], c = (x1 - x0) / m.L, s = (y1 - y0) / m.L
          // Le moment est tracé du côté des fibres tendues.
          const sign = kind === 'M' ? -1 : 1
          const points = values[i].map((v, j) => { const d = (j / 20) * m.L, o = sign * v * scale; return `${X(x0 + c * d - s * o)},${Y(y0 + s * d + c * o)}` })
          const end = (j: number) => { const d = (j / 20) * m.L, o = sign * values[i][j] * scale; return { x: X(x0 + c * d - s * o), y: Y(y0 + s * d + c * o) } }
          return (
            <g key={i}>
              <polygon points={`${X(x0)},${Y(y0)} ${points.join(' ')} ${X(x1)},${Y(y1)}`} fill="#1f4e8c22" stroke="#1f4e8c" strokeWidth="1.5" />
              <line x1={X(x0)} y1={Y(y0)} x2={X(x1)} y2={Y(y1)} stroke="currentColor" strokeWidth="4" />
              {[0, 20].map((j) => <text key={j} x={end(j).x} y={end(j).y} fontSize="13" fill="currentColor" textAnchor="middle">{fmt(values[i][j], 3)}</text>)}
            </g>
          )
        })}
        {data.nodes.map((p, i) => <g key={i}><circle cx={X(p[0])} cy={Y(p[1])} r="5" fill="currentColor" /><text x={X(p[0]) + 8} y={Y(p[1]) + 16} fontSize="14" fill="currentColor">{i + 1}</text></g>)}
      </svg>
    </div>
  )
}

interface Props { group: SheetGroup; level: Level; setLevel(l: Level): void; onInsert?(t: string, drawing?: Blob): void; onSaved(data: SheetData, lines: string[], summary: string): void }

export function Sheets({ group, level, setLevel, onInsert, onSaved }: Props) {
  const [data, setData] = useState<SheetData>(() => sheetDrafts[group] ?? { id: first(group), values: {} })
  const [result, setResult] = useState<SheetResult | null>(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const update = (next: SheetData) => { sheetDrafts[group] = next; setData(next); setResult(null); setError(''); setMessage('') }
  const sheet = SHEETS[data.id]
  const set = (key: string, value: string) => update({ ...data, values: { ...data.values, [key]: value } })
  const given = () => sheet.fields.filter((f) => data.values[f.key]).map((f) => `${f.label} : ${(f.options?.find((o) => o[0] === data.values[f.key])?.[1] ?? data.values[f.key]).replace(/\n/g, ' | ')}`)

  function calculate() {
    setError(''); setResult(null); setMessage('')
    try {
      const out = solveSheet(data.id, data.values)
      setResult(out)
      onSaved(data, [sheet.label, ...given()], out.summary)
    } catch (e) { setError((e as Error).message) }
  }

  return (
    <>
      {Object.values(SHEETS).filter((s) => s.group === group).length > 1 && (
        <div className="sci-row">
          <label>Calcul
            <select aria-label="Calcul" value={data.id} onChange={(e) => update({ id: e.target.value, values: {} })}>
              {Object.entries(SHEETS).filter(([, s]) => s.group === group).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
            </select>
          </label>
        </div>
      )}
      <div className="sci-fields">
        {sheet.fields.map((f) => (
          <label key={f.key} className={f.kind === 'table' ? 'wide' : ''}>{f.label}{f.optional ? ' (facultatif)' : ''}
            {f.kind === 'choice' ? (
              <select aria-label={f.label} value={data.values[f.key] ?? f.example} onChange={(e) => set(f.key, e.target.value)}>
                {f.options!.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
              </select>
            ) : f.kind === 'table' ? (
              <textarea aria-label={f.label} rows={Math.max(3, f.example.split('\n').length + 1)} placeholder={f.example} value={data.values[f.key] ?? ''} onChange={(e) => set(f.key, e.target.value)} />
            ) : (
              <input inputMode={f.kind === 'any' ? 'text' : 'decimal'} aria-label={f.label} placeholder={`ex. ${f.example}`} value={data.values[f.key] ?? ''} onChange={(e) => set(f.key, e.target.value)} onKeyDown={(e) => e.key === 'Enter' && calculate()} />
            )}
          </label>
        ))}
      </div>
      <div className="sci-row">
        <button className="primary" onClick={calculate}>Calculer</button>
        <button onClick={() => update({ id: data.id, values: Object.fromEntries(sheet.fields.map((f) => [f.key, f.example])) })}>Remplir avec un exemple</button>
        <button onClick={() => update({ id: data.id, values: {} })}>Tout effacer</button>
      </div>
      {error && <p className="sci-error" role="alert">{error}</p>}
      {result && (
        <div className="sci-result" data-testid="sci-result">
          <Levels level={level} onChange={setLevel} />
          <h2>{result.summary}</h2>
          {result.results.map((r, i) => <p className="sci-value" key={i}>{r}</p>)}
          {result.frame && <Diagrams data={result.frame} />}
          <small>{result.note}</small>
          {level >= 2 && <><h3>Méthode : {result.method}</h3><p>{result.formula}</p></>}
          {level === 3 && (
            <>
              <h3>Démonstration</h3>
              <Steps steps={result.steps} />
              {result.checks.length > 0 && <><h3>Vérification</h3>{result.checks.map((c) => <div key={c}>{c}</div>)}</>}
            </>
          )}
          <Actions text={() => [sheet.label, ...given(), result.summary, ...result.results].join('\n')} onInsert={onInsert} onNotice={setMessage} />
          {message && <p role="status">{message}</p>}
        </div>
      )}
    </>
  )
}
