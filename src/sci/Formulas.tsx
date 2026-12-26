import { useState } from 'react'
import { SHAPES, svgOf, type Shape } from './shapes'
import { figureImage, formulaPages } from './formulaSheet'

interface Props { onInsert?(text: string, drawing?: Blob): void; onSheet(pages: Blob[]): Promise<void> }

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export function Formulas({ onInsert, onSheet }: Props) {
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const found = SHAPES.filter((s) => plain(s.name).includes(plain(query.trim())))

  async function insert(shape: Shape) {
    setError('')
    try { onInsert!([shape.name, ...shape.formulas].join('\n'), await figureImage(shape)) }
    catch { setError('Cette figure n’a pas pu être insérée.') }
  }
  async function create() {
    setBusy(true); setError('')
    try { await onSheet(await formulaPages()) }
    catch { setError('La feuille n’a pas pu être créée.') }
    finally { setBusy(false) }
  }

  return (
    <>
      <button className="primary sci-wide" disabled={busy} onClick={create}>📄 Créer la feuille de formules dans mon cahier</button>
      <div className="sci-row">
        <input type="search" aria-label="Chercher une figure" placeholder="Chercher une figure…" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {error && <p className="sci-error" role="alert">{error}</p>}
      {(['plane', 'solid'] as const).map((family) => {
        const list = found.filter((s) => s.family === family)
        return list.length > 0 && (
          <section key={family} className="sci-family">
            <h2>{family === 'plane' ? 'Figures planes' : 'Volumes'}</h2>
            <div className="sci-shapes">
              {list.map((s) => (
                <article key={s.id} data-testid="shape">
                  <h3>{s.name}</h3>
                  <div className="sci-figure" dangerouslySetInnerHTML={{ __html: svgOf(s) }} />
                  {s.formulas.map((f) => <div key={f}>{f}</div>)}
                  {onInsert && <button onClick={() => insert(s)}>Insérer sur la feuille</button>}
                </article>
              ))}
            </div>
          </section>
        )
      })}
      {!found.length && <p>Aucune figure ne porte ce nom.</p>}
    </>
  )
}
