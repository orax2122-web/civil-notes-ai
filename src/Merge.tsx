/** Assembler plusieurs PDF (ou cahiers) en un seul cahier, dans l'ordre choisi. Les originaux restent intacts. */
import { useRef, useState } from 'react'
import { readPdf } from './assets'
import { uid } from './model'

export type MergePart =
  | { key: string; kind: 'file'; name: string; count: number; data: ArrayBuffer; info: Awaited<ReturnType<typeof readPdf>> }
  | { key: string; kind: 'notebook'; name: string; count: number; id: string }

interface Props {
  notebooks: { id: string; name: string; count: number }[]
  onCancel(): void
  onAssemble(name: string, parts: MergePart[]): Promise<void>
}

export function MergeDialog({ notebooks, onCancel, onAssemble }: Props) {
  const [parts, setParts] = useState<MergePart[]>([])
  const [name, setName] = useState('Document assemblé')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const total = parts.reduce((n, p) => n + p.count, 0)

  async function addFiles(files: File[]) {
    setError('')
    const refused: string[] = []
    for (const f of files) {
      setBusy(`Lecture de ${f.name}…`)
      try {
        const data = await f.arrayBuffer(), info = await readPdf(data)
        setParts((old) => [...old, { key: uid(), kind: 'file', name: f.name.replace(/\.pdf$/i, ''), count: info.length, data, info }])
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
        <ol className="merge-list">
          {parts.map((p, i) => (
            <li key={p.key}>
              <span><b>{i + 1}. {p.name}</b><small>{p.count} page{p.count > 1 ? 's' : ''}{p.kind === 'notebook' ? ' · cahier' : ''}</small></span>
              <button aria-label={`Monter ${p.name}`} disabled={!i} onClick={() => shift(i, -1)}>↑</button>
              <button aria-label={`Descendre ${p.name}`} disabled={i === parts.length - 1} onClick={() => shift(i, 1)}>↓</button>
              <button aria-label={`Retirer ${p.name}`} onClick={() => setParts(parts.filter((x) => x.key !== p.key))}>✕</button>
            </li>
          ))}
        </ol>
        <input ref={input} data-testid="merge-input" type="file" accept=".pdf,application/pdf" multiple hidden
          onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; addFiles(f) }} />
        <button disabled={!!busy} onClick={() => input.current!.click()}>📄 Ajouter des fichiers PDF</button>
        {notebooks.length > 0 && (
          <select aria-label="Ajouter un cahier" value="" onChange={(e) => {
            const n = notebooks.find((x) => x.id === e.target.value)
            if (n) setParts([...parts, { key: uid(), kind: 'notebook', id: n.id, name: n.name, count: n.count }])
          }}>
            <option value="">📓 Ajouter un cahier déjà dans l’application…</option>
            {notebooks.map((n) => <option key={n.id} value={n.id}>{n.name} ({n.count} p.)</option>)}
          </select>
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
      </div>
    </div>
  )
}
