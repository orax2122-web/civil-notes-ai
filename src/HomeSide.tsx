/** Panneau de gauche de « Mes notes » : toutes les notes, favoris, corbeille et dossiers. */
import { useState, type ReactNode } from 'react'
import type { Folder } from './model'
import { Icon } from './Icon'

/** « all », « fav », « trash » ou l'identifiant d'un dossier. */
export type View = string

/** Un dossier et tous ses sous-dossiers. */
export function folderTree(folders: Folder[], id: string): Set<string> {
  const ids = new Set([id])
  for (let size = 0; size !== ids.size;) {
    size = ids.size
    for (const f of folders) if (f.parentId && ids.has(f.parentId)) ids.add(f.id)
  }
  return ids
}

interface Props {
  view: View; folders: Folder[]
  counts: { all: number; fav: number; trash: number; folder(id: string): number }
  onView(v: View): void; onSettings(): void
  onNewFolder(parentId: string | null): void; onRenameFolder(f: Folder): void; onDeleteFolder(f: Folder): void
}

export function HomeSide({ view, folders, counts, onView, onSettings, onNewFolder, onRenameFolder, onDeleteFolder }: Props) {
  const [toggled, setToggled] = useState<Set<string>>(new Set())
  const [manage, setManage] = useState(false)
  // La liste entière reste repliée tant qu'on ne touche pas « Dossiers ».
  const [unfolded, setUnfolded] = useState(false)
  const row = (id: View, icon: ReactNode, label: string, count: number) => (
    <button className="side-row" aria-current={view === id ? 'true' : undefined} onClick={() => onView(id)}>
      <span aria-hidden="true">{icon}</span><span>{label}</span><small>{count}</small>
    </button>
  )
  // Les dossiers d'un programme d'études sont nombreux : ils sont repliés au départ.
  const closed = (id: string) => toggled.has(id) !== id.startsWith('prog-')
  const toggle = (id: string) => setToggled((old) => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next })

  const tree = (parentId: string | null, depth: number): React.ReactNode => folders.filter((f) => f.parentId === parentId).map((f) => {
    const children = folders.some((c) => c.parentId === f.id)
    return (
      <div key={f.id}>
        <div className="side-folder" style={{ paddingLeft: depth * 10 }}>
          {children ? <button className="twist" aria-label={`${closed(f.id) ? 'Déplier' : 'Replier'} ${f.name}`} onClick={() => toggle(f.id)}>{closed(f.id) ? '›' : '⌄'}</button> : <span className="twist" />}
          {row(f.id, <Icon name="folder" size={20} />, f.name, counts.folder(f.id))}
        </div>
        {manage && (
          <div className="side-manage" style={{ paddingLeft: depth * 10 + 40 }}>
            <button aria-label={`Renommer le dossier ${f.name}`} onClick={() => onRenameFolder(f)}>Renommer</button>
            <button aria-label={`Sous-dossier dans ${f.name}`} onClick={() => onNewFolder(f.id)}>+ Sous-dossier</button>
            <button aria-label={`Supprimer le dossier ${f.name}`} onClick={() => onDeleteFolder(f)}>Supprimer</button>
          </div>
        )}
        {!closed(f.id) && tree(f.id, depth + 1)}
      </div>
    )
  })

  return (
    <nav className="home-side" aria-label="Classement des notes">
      <div className="side-top"><b>Civil Notes</b><button aria-label="Réglages" title="Réglages" onClick={onSettings}><Icon name="gear" size={20} /></button></div>
      {row('all', <Icon name="note" size={20} />, 'Toutes les notes', counts.all)}
      {row('fav', <Icon name="star" size={20} />, 'Favoris', counts.fav)}
      {row('trash', <Icon name="bin" size={20} />, 'Corbeille', counts.trash)}
      <hr />
      <button className="side-title" aria-expanded={unfolded || manage} onClick={() => { setUnfolded(!(unfolded || manage)); setManage(false) }}>
        <span aria-hidden="true"><Icon name="folder" size={20} /></span><span>Dossiers</span><small>{unfolded || manage ? '⌄' : '›'}</small>
      </button>
      {(unfolded || manage) && tree(null, 0)}
      {manage && <button className="side-row" onClick={() => onNewFolder(null)}><span aria-hidden="true">＋</span><span>Nouveau dossier</span></button>}
      <button className="manage" aria-pressed={manage} onClick={() => { setManage(!manage); setUnfolded(true) }}>{manage ? 'Terminer la gestion' : 'Gérer les dossiers'}</button>
    </nav>
  )
}
