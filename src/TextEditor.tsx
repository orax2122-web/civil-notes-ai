/** Fenêtre de modification du texte d'un fichier Word ou PowerPoint, paragraphe par paragraphe. */
import { useEffect, useState } from 'react'
import { getAsset } from './db'
import { readPassages, type Kind, type Passage } from './office/edit'

interface Props { source: string; name: string; kind: Kind; onCancel(): void; onApply(edits: Map<number, string>): void }

export function TextEditor({ source, name, kind, onCancel, onApply }: Props) {
  const [list, setList] = useState<Passage[] | null>(null)
  const [edits, setEdits] = useState(new Map<number, string>())
  const [error, setError] = useState('')
  const [find, setFind] = useState('')
  useEffect(() => {
    getAsset(source).then((a) => readPassages(a!.data, kind)).then(setList).catch(() => setError('Le texte de ce fichier n’a pas pu être lu.'))
  }, [source])
  const changed = [...edits].filter(([id, v]) => list?.find((p) => p.id === id)?.text !== v)
  return (
    <div className="overlay">
      <div className="dialog text-editor" role="dialog" aria-modal="true" aria-label="Modifier le texte">
        <h2>Modifier le texte de {name}</h2>
        <p className="save-note">La mise en forme est conservée. Une copie « (modifié) » est créée : l’original reste intact.</p>
        <input aria-label="Chercher un passage" placeholder="Chercher un passage…" value={find} onChange={(e) => setFind(e.target.value)} />
        <div className="passages">
          {!list && !error && <p role="status">Lecture du texte…</p>}
          {error && <p role="alert">{error}</p>}
          {list && !list.length && <p>Aucun texte modifiable : le contenu est en images.</p>}
          {list?.map((p, i) => {
            const value = edits.get(p.id) ?? p.text
            if (find && !value.toLowerCase().includes(find.toLowerCase())) return null
            return (
              <div key={p.id}>
                {p.group !== list[i - 1]?.group && <h3>{p.group}</h3>}
                <textarea aria-label={`Passage ${i + 1}`} value={value} rows={Math.ceil(value.length / 60) || 1}
                  onChange={(e) => setEdits(new Map(edits).set(p.id, e.target.value.replace(/\n/g, ' ')))} />
              </div>
            )
          })}
        </div>
        <div className="actions">
          <button onClick={onCancel}>Annuler</button>
          <button className="primary" disabled={!changed.length} onClick={() => onApply(new Map(changed))}>Appliquer ({changed.length})</button>
        </div>
      </div>
    </div>
  )
}
