/** Réunir des cahiers déjà dans l'application. Les fichiers de la tablette se combinent à l'importation. */
import { useEffect, useState } from 'react'
import { renderPage } from './export'
import { uid, type Page } from './model'
import { Grip, moveTo } from './reorder'

export interface MergePart { key: string; name: string; pages: Page[] }

interface Props {
  notebooks: { id: string; name: string; pages: Page[] }[]
  /** Cahiers déjà choisis, dans l'ordre de sélection. */
  start?: string[]
  onCancel(): void
  onAssemble(name: string, parts: MergePart[]): Promise<void>
}

const picture = async (page: Page, side: number) => (await renderPage(page, side / (Math.max(page.paper.width, page.paper.height) * 96 / 25.4))).toDataURL('image/jpeg', 0.85)
const count = (n: number) => `${n} page${n > 1 ? 's' : ''}`

function Picture({ page, side, alt = '' }: { page: Page; side: number; alt?: string }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    let gone = false
    setUrl('')
    picture(page, side).then((u) => { if (!gone) setUrl(u) }).catch(() => {})
    return () => { gone = true }
  }, [page.id])
  return url ? <img src={url} alt={alt} /> : <span aria-hidden="true">📄</span>
}

/** Lecture d'un cahier en grand, avant de le réunir aux autres. */
function Viewer({ part, onClose }: { part: MergePart; onClose(): void }) {
  const [index, setIndex] = useState(0)
  return (
    <div className="merge-viewer" role="dialog" aria-label={`Aperçu de ${part.name}`}>
      <div className="merge-bar">
        <b>{part.name}</b>
        <button aria-label="Page précédente de l’aperçu" disabled={!index} onClick={() => setIndex(index - 1)}>‹</button>
        <span>{index + 1} / {part.pages.length}</span>
        <button aria-label="Page suivante de l’aperçu" disabled={index === part.pages.length - 1} onClick={() => setIndex(index + 1)}>›</button>
        <button onClick={onClose}>Fermer l’aperçu</button>
      </div>
      <div className="merge-page"><Picture page={part.pages[index]} side={1600} alt={`Page ${index + 1}`} /></div>
    </div>
  )
}

export function MergeDialog({ notebooks, start = [], onCancel, onAssemble }: Props) {
  const [parts, setParts] = useState<MergePart[]>(() => start.flatMap((id) => notebooks.find((n) => n.id === id) ?? []).map((n) => ({ key: uid(), name: n.name, pages: n.pages })))
  const [name, setName] = useState('Document combiné')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [viewing, setViewing] = useState<MergePart | null>(null)
  const total = parts.reduce((n, p) => n + p.pages.length, 0)
  const shift = (i: number, by: number) => setParts((old) => {
    const next = old.slice();
    [next[i], next[i + by]] = [next[i + by], next[i]]
    return next
  })

  return (
    <div className="overlay">
      <div className="dialog merge" role="dialog" aria-modal="true" aria-label="Combiner des cahiers">
        <h2>Combiner des cahiers</h2>
        <p>Touchez au moins deux cahiers ci-dessous. Pour combiner des fichiers de la tablette, utilisez « Importer ».</p>
        {parts.length > 0 && (
          <ol className="merge-grid chosen">
            {parts.map((p, i) => (
              <li key={p.key} data-key={p.key}>
                {parts.length > 1 && <Grip id={p.key} name={p.name} onMove={(from, to) => setParts((old) => moveTo(old, old.find((x) => x.key === from)!, old.find((x) => x.key === to)!))} />}
                <button className="merge-cover" aria-label={`Voir ${p.name}`} onClick={() => setViewing(p)}><Picture page={p.pages[0]} side={700} /></button>
                <b>{i + 1}. {p.name}</b>
                <small>{count(p.pages.length)}</small>
                <div>
                  <button aria-label={`Avancer ${p.name}`} disabled={!i} onClick={() => shift(i, -1)}>←</button>
                  <button aria-label={`Reculer ${p.name}`} disabled={i === parts.length - 1} onClick={() => shift(i, 1)}>→</button>
                  <button aria-label={`Retirer ${p.name}`} onClick={() => setParts(parts.filter((x) => x.key !== p.key))}>✕</button>
                </div>
              </li>
            ))}
          </ol>
        )}
        <div className="merge-grid shelf" role="group" aria-label="Cahiers disponibles">
          {notebooks.map((n) => (
            <button key={n.id} className="shelf-item" onClick={() => setParts((old) => [...old, { key: uid(), name: n.name, pages: n.pages }])}>
              <span className="merge-cover"><Picture page={n.pages[0]} side={400} /></span>
              <b>{n.name}</b><small>{count(n.pages.length)}</small>
            </button>
          ))}
        </div>
        <label>Nom<input aria-label="Nom du document" value={name} onChange={(e) => setName(e.target.value)} /></label>
        {busy && <p role="status">{busy}</p>}
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          <button onClick={onCancel}>Annuler</button>
          <button className="primary" disabled={parts.length < 2 || !!busy} onClick={async () => {
            setBusy('Assemblage…'); setError('')
            try { await onAssemble(name.trim() || 'Document combiné', parts) } catch (e) {
              console.error(e); setBusy(''); setError('La combinaison a échoué. La place disponible est peut-être insuffisante.')
            }
          }}>Combiner{total ? ` (${total} pages)` : ''}</button>
        </div>
        {viewing && <Viewer part={viewing} onClose={() => setViewing(null)} />}
      </div>
    </div>
  )
}
