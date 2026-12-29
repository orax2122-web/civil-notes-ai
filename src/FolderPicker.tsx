/** Choisir un dossier en l'ouvrant comme dans l'Explorateur, plutôt que dans une longue liste. */
import { useState } from 'react'
import type { Folder } from './model'

interface Props { folders: Folder[]; start: string | null; onPick(id: string | null): void; onCancel(): void; verb?: string }

export function folderTrail(folders: Folder[], id: string | null) {
  const trail: Folder[] = []
  for (let f = folders.find((x) => x.id === id); f; f = folders.find((x) => x.id === f!.parentId)) trail.unshift(f)
  return trail
}

export function FolderPicker({ folders, start, onPick, onCancel, verb = 'Ranger ici' }: Props) {
  const [at, setAt] = useState(start)
  const trail = folderTrail(folders, at), inside = folders.filter((f) => f.parentId === at)
  return (
    <div className="overlay top" onClick={(e) => { if (e.target === e.currentTarget) onCancel() }}>
      <div className="dialog picker" role="dialog" aria-modal="true" aria-label="Choisir un dossier">
        <nav className="explorer-bar">
          <button aria-label="Dossier précédent" disabled={!at} onClick={() => setAt(trail[trail.length - 1]?.parentId ?? null)}>←</button>
          <div className="crumbs">
            <button onClick={() => setAt(null)}>Mes notes</button>
            {trail.map((f) => <span key={f.id}>› <button onClick={() => setAt(f.id)}>{f.name}</button></span>)}
          </div>
          <button aria-label="Fermer le choix du dossier" onClick={onCancel}>✕</button>
        </nav>
        <div className="picker-body">
          <div className="folder-grid">
            {inside.map((f) => (
              <button key={f.id} className="folder-tile" onClick={() => setAt(f.id)}><span aria-hidden="true">📁</span><b>{f.name}</b></button>
            ))}
          </div>
          {!inside.length && <p>Aucun sous-dossier ici.</p>}
        </div>
        <div className="actions">
          <button onClick={onCancel}>Annuler</button>
          <button className="primary" onClick={() => onPick(at)}>{at ? verb : 'Hors de tout dossier'}</button>
        </div>
      </div>
    </div>
  )
}
