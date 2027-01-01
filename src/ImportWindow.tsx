/**
 * Fenêtre d'importation : on voit les documents choisis avant de les ajouter.
 * La première fenêtre, celle qui parcourt la tablette, appartient à Android et ne peut pas être changée.
 */
import { useEffect, useState } from 'react'
import { fileSize, isText } from './anyfile'
import { pdfPreview, readPdf } from './assets'
import { FolderPicker, folderTrail } from './FolderPicker'
import { Grip, moveTo } from './reorder'
import { uid, type Folder } from './model'

interface Item { key: string; file: File; kind: 'pdf' | 'image' | 'other'; cover: string; pages: number; note: string }

const ICONS: Record<string, string> = { docx: '📘', xlsx: '📗', csv: '📗', pptx: '📙' }
const extension = (name: string) => name.split('.').pop()!.toLowerCase()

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
  if (file.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp|avif)$/i.test(file.name)) return { ...item, kind: 'image', cover: URL.createObjectURL(file) }
  const ext = extension(file.name)
  const note = ['docx', 'xlsx', 'pptx', 'csv'].includes(ext) ? 'Aperçu après l’importation' : isText(file) ? 'Texte' : ['doc', 'xls', 'ppt'].includes(ext) ? 'Ancien format : gardé tel quel' : 'Gardé tel quel'
  return { ...item, note }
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

interface Props {
  files: File[]; folders: Folder[]; folder: string | null; onCancel(): void
  /** `combine` : le nom du document unique à créer, ou rien pour importer chaque fichier à part. */
  onImport(files: File[], folderId: string | null, combine?: string): void
}

export function ImportWindow({ files, folders, folder, onCancel, onImport }: Props) {
  const [items, setItems] = useState<Item[]>([])
  const [removed, setRemoved] = useState<Set<File>>(new Set())
  const [target, setTarget] = useState(folder)
  const [picking, setPicking] = useState(false)
  const [viewing, setViewing] = useState<Item | null>(null)
  const [combine, setCombine] = useState(false)
  const [name, setName] = useState('Document combiné')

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
  // Seuls les PDF et les images lisibles peuvent devenir un seul document.
  const joinable = kept.filter((i) => i.kind !== 'other' && i.cover)
  const together = combine && joinable.length > 1
  const shift = (key: string, by: number) => setItems((old) => {
    const shown = old.filter((i) => !removed.has(i.file)), at = shown.findIndex((i) => i.key === key), other = shown[at + by]
    const next = old.slice(), a = next.indexOf(shown[at]), b = next.indexOf(other)
    ;[next[a], next[b]] = [next[b], next[a]]
    return next
  })
  const drag = (from: string, to: string) => setItems((old) => moveTo(old, old.find((i) => i.key === from)!, old.find((i) => i.key === to)!))
  const byName = () => setItems((old) => [...old].sort((a, b) => a.file.name.localeCompare(b.file.name, 'fr', { numeric: true })))
  return (
    <div className="overlay">
      <div className="dialog merge" role="dialog" aria-modal="true" aria-label="Importer des documents">
        <h2>Importer des documents</h2>
        {joinable.length > 1 && (
          <div className="combine" role="group" aria-label="Façon d’importer">
            <button aria-pressed={!combine} onClick={() => setCombine(false)}><b>Importer séparément</b><small>Un cahier par fichier</small></button>
            <button aria-pressed={combine} onClick={() => setCombine(true)}><b>📚 Combiner les fichiers</b><small>Un seul document, dans l’ordre affiché</small></button>
          </div>
        )}
        {together && <>
          <label className="combined-name">Nom du document<input aria-label="Nom du document combiné" value={name} onChange={(e) => setName(e.target.value)} /></label>
          {joinable.length < kept.length && <p>Les autres fichiers seront importés à part.</p>}
        </>}
        {kept.length > 1 && <div className="order-bar">
          <span>Ordre : faites glisser <b>⠿</b> ou touchez les flèches.</span>
          <button onClick={byName}>Trier par nom (1, 2, 3…)</button>
        </div>}
        <ol className="merge-grid">
          {kept.map((i, at) => (
            <li key={i.key} data-key={i.key}>
              {kept.length > 1 && <Grip id={i.key} name={i.file.name} onMove={drag} />}
              <button className="merge-cover" aria-label={`Voir ${i.file.name}`} disabled={!i.cover} onClick={() => setViewing(i)}>
                {i.cover ? <img src={i.cover} alt="" /> : <span aria-hidden="true">{ICONS[extension(i.file.name)] ?? '📄'}</span>}
              </button>
              <b>{kept.length > 1 ? `${at + 1}. ` : ''}{i.file.name}</b>
              <small>{[i.pages ? `${i.pages} page${i.pages > 1 ? 's' : ''}` : '', fileSize(i.file.size), i.note].filter(Boolean).join(' · ')}</small>
              <div>
                {kept.length > 1 && <>
                  <button aria-label={`Avancer ${i.file.name}`} disabled={!at} onClick={() => shift(i.key, -1)}>←</button>
                  <button aria-label={`Reculer ${i.file.name}`} disabled={at === kept.length - 1} onClick={() => shift(i.key, 1)}>→</button>
                </>}
                <button aria-label={`Retirer ${i.file.name}`} onClick={() => setRemoved(new Set([...removed, i.file]))}>✕ Retirer</button>
              </div>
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
          <button className="primary" disabled={!ready || !kept.length} onClick={() => onImport(kept.map((i) => i.file), target, together ? name.trim() || 'Document combiné' : undefined)}>{together ? `Combiner et ouvrir (${joinable.length})` : `Importer (${kept.length})`}</button>
        </div>
        {viewing && <Viewer item={viewing} onClose={() => setViewing(null)} />}
      </div>
      {picking && <FolderPicker folders={folders} start={target} verb="Importer ici" onCancel={() => setPicking(false)} onPick={(id) => { setTarget(id); setPicking(false) }} />}
    </div>
  )
}
