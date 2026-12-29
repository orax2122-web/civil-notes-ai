/** Assembler plusieurs PDF (ou cahiers) en un seul cahier, dans l'ordre choisi. Les originaux restent intacts. */
import { useEffect, useRef, useState } from 'react'
import { pdfPreview, readPdf } from './assets'
import { renderPage } from './export'
import { uid, type Page } from './model'

export type MergePart =
  | { key: string; kind: 'file'; name: string; count: number; cover: string; data: ArrayBuffer; info: Awaited<ReturnType<typeof readPdf>> }
  | { key: string; kind: 'notebook'; name: string; count: number; id: string; pages: Page[] }

interface Props {
  notebooks: { id: string; name: string; pages: Page[] }[]
  onCancel(): void
  onAssemble(name: string, parts: MergePart[]): Promise<void>
}

/** Image d'une page, fichier à ajouter ou cahier existant. */
async function picture(part: MergePart, index: number, side: number) {
  if (part.kind === 'file') return pdfPreview(part.data, index, side)
  const page = part.pages[index]
  return (await renderPage(page, side / (Math.max(page.paper.width, page.paper.height) * 96 / 25.4))).toDataURL('image/jpeg', 0.85)
}

function Cover({ part }: { part: MergePart }) {
  const [url, setUrl] = useState(part.kind === 'file' ? part.cover : '')
  useEffect(() => {
    let gone = false
    if (part.kind === 'notebook') picture(part, 0, 700).then((u) => { if (!gone) setUrl(u) }).catch(() => {})
    return () => { gone = true }
  }, [part.key])
  return url ? <img src={url} alt="" /> : <span aria-hidden="true">📄</span>
}

/** Lecture d'un document en grand, avant de l'assembler. */
function Viewer({ part, onClose }: { part: MergePart; onClose(): void }) {
  const [index, setIndex] = useState(0)
  const [url, setUrl] = useState('')
  useEffect(() => {
    let gone = false
    setUrl('')
    picture(part, index, 1600).then((u) => { if (!gone) setUrl(u) }).catch(() => {})
    return () => { gone = true }
  }, [index, part.key])
  return (
    <div className="merge-viewer" role="dialog" aria-label={`Aperçu de ${part.name}`}>
      <div className="merge-bar">
        <b>{part.name}</b>
        <button aria-label="Page précédente de l’aperçu" disabled={!index} onClick={() => setIndex(index - 1)}>‹</button>
        <span>{index + 1} / {part.count}</span>
        <button aria-label="Page suivante de l’aperçu" disabled={index === part.count - 1} onClick={() => setIndex(index + 1)}>›</button>
        <button onClick={onClose}>Fermer l’aperçu</button>
      </div>
      <div className="merge-page">{url ? <img src={url} alt={`Page ${index + 1}`} /> : <p>Chargement…</p>}</div>
    </div>
  )
}

export function MergeDialog({ notebooks, onCancel, onAssemble }: Props) {
  const [parts, setParts] = useState<MergePart[]>([])
  const [name, setName] = useState('Document assemblé')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [viewing, setViewing] = useState<MergePart | null>(null)
  const [shelf, setShelf] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const total = parts.reduce((n, p) => n + p.count, 0)

  async function addFiles(files: File[]) {
    setError('')
    const refused: string[] = []
    for (const f of files) {
      setBusy(`Lecture de ${f.name}…`)
      try {
        const data = await f.arrayBuffer(), info = await readPdf(data)
        const cover = await pdfPreview(data, 0, 700)
        setParts((old) => [...old, { key: uid(), kind: 'file', name: f.name.replace(/\.pdf$/i, ''), count: info.length, cover, data, info }])
      } catch (e) {
        refused.push((e as Error).name === 'PasswordException' ? `${f.name} (protégé par un mot de passe)` : f.name)
      }
    }
    setBusy('')
    if (refused.length) setError(`Non ajouté : ${refused.join(', ')}.`)
  }
  const shift = (i: number, by: number) => setParts((old) => {
    const next = old.slice();
    [next[i], next[i + by]] = [next[i + by], next[i]]
    return next
  })

  return (
    <div className="overlay">
      <div className="dialog merge" role="dialog" aria-modal="true" aria-label="Assembler des PDF">
        <h2>Assembler des PDF</h2>
        <p>Choisissez au moins deux éléments, puis mettez-les dans l’ordre.</p>
        <ol className="merge-grid">
          {parts.map((p, i) => (
            <li key={p.key}>
              <button className="merge-cover" aria-label={`Voir ${p.name}`} onClick={() => setViewing(p)}><Cover part={p} /></button>
              <b>{i + 1}. {p.name}</b>
              <small>{p.count} page{p.count > 1 ? 's' : ''}{p.kind === 'notebook' ? ' · cahier' : ''}</small>
              <div>
                <button aria-label={`Avancer ${p.name}`} disabled={!i} onClick={() => shift(i, -1)}>←</button>
                <button aria-label={`Reculer ${p.name}`} disabled={i === parts.length - 1} onClick={() => shift(i, 1)}>→</button>
                <button aria-label={`Retirer ${p.name}`} onClick={() => setParts(parts.filter((x) => x.key !== p.key))}>✕</button>
              </div>
            </li>
          ))}
          <li><button className="merge-cover merge-add" disabled={!!busy} onClick={() => input.current!.click()}><span aria-hidden="true">＋</span>Ajouter des fichiers PDF</button></li>
        </ol>
        <input ref={input} data-testid="merge-input" type="file" accept=".pdf,application/pdf" multiple hidden
          onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; addFiles(f) }} />
        {notebooks.length > 0 && <button onClick={() => setShelf(true)}>📓 Ajouter un cahier déjà dans l’application</button>}
        {shelf && (
          <div className="merge-viewer" role="dialog" aria-label="Choisir un cahier">
            <div className="merge-bar"><b>Choisir un cahier</b><button onClick={() => setShelf(false)}>Fermer</button></div>
            <div className="merge-page shelf">
              <div className="merge-grid">
                {notebooks.map((n) => (
                  <button key={n.id} className="shelf-item" onClick={() => {
                    setParts((old) => [...old, { key: uid(), kind: 'notebook', id: n.id, name: n.name, count: n.pages.length, pages: n.pages }])
                    setShelf(false)
                  }}>
                    <span className="merge-cover"><Cover part={{ key: n.id, kind: 'notebook', id: n.id, name: n.name, count: n.pages.length, pages: n.pages }} /></span>
                    <b>{n.name}</b><small>{n.pages.length} page{n.pages.length > 1 ? 's' : ''}</small>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
        <label>Nom<input aria-label="Nom du document" value={name} onChange={(e) => setName(e.target.value)} /></label>
        {busy && <p role="status">{busy}</p>}
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          <button onClick={onCancel}>Annuler</button>
          <button className="primary" disabled={parts.length < 2 || !!busy} onClick={async () => {
            setBusy('Assemblage…'); setError('')
            try { await onAssemble(name.trim() || 'Document assemblé', parts) } catch (e) {
              console.error(e); setBusy(''); setError('L’assemblage a échoué. La place disponible est peut-être insuffisante.')
            }
          }}>Assembler{total ? ` (${total} pages)` : ''}</button>
        </div>
        {viewing && <Viewer part={viewing} onClose={() => setViewing(null)} />}
      </div>
    </div>
  )
}
