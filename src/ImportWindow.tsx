/**
 * Fenêtre d'importation : on voit les documents choisis avant de les ajouter.
 * La première fenêtre, celle qui parcourt la tablette, appartient à Android et ne peut pas être changée.
 */
import { useEffect, useState } from 'react'
import { pdfPreview, readPdf } from './assets'
import { FolderPicker, folderTrail } from './FolderPicker'
import { uid, type Folder } from './model'

interface Item { key: string; file: File; kind: 'pdf' | 'image' | 'other'; cover: string; pages: number; note: string }

const ICONS: Record<string, string> = { docx: '📘', xlsx: '📗', csv: '📗', pptx: '📙' }
const extension = (name: string) => name.split('.').pop()!.toLowerCase()
const size = (bytes: number) => (bytes > 1e6 ? `${(bytes / 1e6).toFixed(1)} Mo` : `${Math.max(1, Math.round(bytes / 1e3))} ko`)

async function read(file: File): Promise<Item> {
  const item: Item = { key: uid(), file, kind: 'other', cover: '', pages: 0, note: '' }
  if (extension(file.name) === 'pdf') {
    try {
      const data = await file.arrayBuffer()
      return { ...item, kind: 'pdf', pages: (await readPdf(data)).length, cover: await pdfPreview(data, 0, 700) }
    } catch (e) {
      return { ...item, note: (e as Error).name === 'PasswordException' ? 'Protégé par un mot de passe' : 'Illisible' }
    }
  }
  if (file.type.startsWith('image/')) return { ...item, kind: 'image', cover: URL.createObjectURL(file) }
  return { ...item, note: ['doc', 'xls', 'ppt'].includes(extension(file.name)) ? 'Ancien format : à enregistrer en format récent' : 'Aperçu après l’importation' }
}

function Viewer({ item, onClose }: { item: Item; onClose(): void }) {
  const [index, setIndex] = useState(0)
  const [url, setUrl] = useState('')
  useEffect(() => {
    let gone = false
    setUrl('')
    if (item.kind === 'image') setUrl(item.cover)
    else item.file.arrayBuffer().then((d) => pdfPreview(d, index, 1600)).then((u) => { if (!gone) setUrl(u) }).catch(() => {})
    return () => { gone = true }
  }, [index])
  return (
    <div className="merge-viewer" role="dialog" aria-label={`Aperçu de ${item.file.name}`}>
      <div className="merge-bar">
        <b>{item.file.name}</b>
        {item.pages > 1 && <>
          <button aria-label="Page précédente de l’aperçu" disabled={!index} onClick={() => setIndex(index - 1)}>‹</button>
          <span>{index + 1} / {item.pages}</span>
          <button aria-label="Page suivante de l’aperçu" disabled={index === item.pages - 1} onClick={() => setIndex(index + 1)}>›</button>
        </>}
        <button onClick={onClose}>Fermer l’aperçu</button>
      </div>
      <div className="merge-page">{url ? <img src={url} alt={`Page ${index + 1}`} /> : <p>Chargement…</p>}</div>
    </div>
  )
}

interface Props { files: File[]; folders: Folder[]; folder: string | null; onCancel(): void; onImport(files: File[], folderId: string | null): void }

export function ImportWindow({ files, folders, folder, onCancel, onImport }: Props) {
  const [items, setItems] = useState<Item[]>([])
  const [removed, setRemoved] = useState<Set<File>>(new Set())
  const [target, setTarget] = useState(folder)
  const [picking, setPicking] = useState(false)
  const [viewing, setViewing] = useState<Item | null>(null)

  useEffect(() => {
    let gone = false
    ;(async () => {
      // Un document après l'autre : la tablette n'en garde pas plusieurs gros en mémoire.
      for (const f of files) {
        const item = await read(f)
        if (gone) return
        setItems((old) => [...old, item])
      }
    })()
    return () => { gone = true }
  }, [])

  const kept = items.filter((i) => !removed.has(i.file))
  const ready = items.length === files.length
  const trail = folderTrail(folders, target)
  return (
    <div className="overlay">
      <div className="dialog merge" role="dialog" aria-modal="true" aria-label="Importer des documents">
        <h2>Importer des documents</h2>
        <ol className="merge-grid">
          {kept.map((i) => (
            <li key={i.key}>
              <button className="merge-cover" aria-label={`Voir ${i.file.name}`} disabled={!i.cover} onClick={() => setViewing(i)}>
                {i.cover ? <img src={i.cover} alt="" /> : <span aria-hidden="true">{ICONS[extension(i.file.name)] ?? '📄'}</span>}
              </button>
              <b>{i.file.name}</b>
              <small>{[i.pages ? `${i.pages} page${i.pages > 1 ? 's' : ''}` : '', size(i.file.size), i.note].filter(Boolean).join(' · ')}</small>
              <div><button aria-label={`Retirer ${i.file.name}`} onClick={() => setRemoved(new Set([...removed, i.file]))}>✕ Retirer</button></div>
            </li>
          ))}
        </ol>
        {!ready && <p role="status">Lecture des documents…</p>}
        <div className="destination">
          <span>📁 {trail.length ? trail.map((f) => f.name).join(' › ') : 'Aucun dossier'}</span>
          <button onClick={() => setPicking(true)}>Changer de dossier</button>
        </div>
        <div className="actions">
          <button onClick={onCancel}>Annuler</button>
          <button className="primary" disabled={!ready || !kept.length} onClick={() => onImport(kept.map((i) => i.file), target)}>Importer ({kept.length})</button>
        </div>
        {viewing && <Viewer item={viewing} onClose={() => setViewing(null)} />}
      </div>
      {picking && <FolderPicker folders={folders} start={target} verb="Importer ici" onCancel={() => setPicking(false)} onPick={(id) => { setTarget(id); setPicking(false) }} />}
    </div>
  )
}
