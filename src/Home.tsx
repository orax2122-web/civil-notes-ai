import { useEffect, useRef, useState } from 'react'
import { getAsset } from './db'
import { renderPage } from './export'
import { fold, search, type Folder, type Library, type Notebook, type Page } from './model'
import { HomeSide, folderTree, type View } from './HomeSide'
import { folderLabel } from './program'
import { FolderPicker } from './FolderPicker'
import { Grip, useSidePanel } from './Grip'
import { Icon } from './Icon'

const TINTS = ['#1763a6', '#0d7d70', '#b8336a', '#7a5cc4', '#4d7c0f']

// Les vignettes sont préparées une par une et gardées tant que la page ne change pas.
const thumbs = new Map<string, string>()
let queue: Promise<unknown> = Promise.resolve()

export function Thumb({ page }: { page: Page }) {
  const key = `${page.id}:${page.updatedAt}`
  const [url, setUrl] = useState(() => thumbs.get(key))
  const [seen, setSeen] = useState(false)
  const box = useRef<HTMLSpanElement>(null)
  // Un long document n'est pas dessiné d'un coup : seulement les vignettes qui approchent de l'écran.
  useEffect(() => {
    const observer = new IntersectionObserver(([e]) => { if (e.isIntersecting) setSeen(true) }, { rootMargin: '300px' })
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (thumbs.has(key)) return setUrl(thumbs.get(key))
    if (page.sheet || !seen) return
    let gone = false
    queue = queue.then(async () => {
      if (gone) return
      try {
        const made = (await renderPage(page, 0.3)).toDataURL('image/jpeg', 0.8)
        // Les anciennes versions de la même page ne servent plus.
        for (const old of thumbs.keys()) if (old.startsWith(`${page.id}:`)) thumbs.delete(old)
        thumbs.set(key, made)
        if (!gone) setUrl(made)
      } catch { /* vignette indisponible : la carte reste utilisable */ }
    })
    return () => { gone = true }
  }, [key, seen])
  return <span className="thumb" ref={box}>{page.sheet ? <span aria-hidden="true">📊</span> : url && <img src={url} alt="" />}</span>
}

/** « Aujourd'hui 14:05 », « Hier », sinon la date. */
export function when(t: number, now = Date.now()) {
  const d = new Date(t), day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const diff = Math.round((day(new Date(now)) - day(d)) / 86_400_000)
  return diff <= 0 ? `Aujourd’hui ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : diff === 1 ? 'Hier' : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** Chaque cahier avec sa dernière page modifiée, du plus récent au plus ancien. */
export function notes(lib: Library) {
  return lib.notebooks.flatMap((notebook) => {
    const pages = lib.pages.filter((p) => p.notebookId === notebook.id)
    if (!pages.length) return []
    const last = pages.reduce((a, b) => (b.updatedAt > a.updatedAt ? b : a))
    // La vignette sert de couverture : première page qui contient quelque chose.
    const ordered = notebook.pageIds.flatMap((id) => pages.find((p) => p.id === id) ?? [])
    const cover = ordered.find((p) => p.elements.length || p.pdf || p.bg || p.sheet) ?? last
    return [{ notebook, page: last, cover, count: pages.length, at: Math.max(last.updatedAt, notebook.updatedAt) }]
  }).sort((a, b) => b.at - a.at)
}

/** Image choisie pour le fond de cet écran, et son intensité (0 à 1). */
export interface HomeWallpaper { asset: string; opacity: number }

function useBackdrop(wallpaper?: HomeWallpaper | null) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    let made = '', gone = false
    setUrl('')
    if (wallpaper) getAsset(wallpaper.asset).then((a) => { if (a && !gone) setUrl((made = URL.createObjectURL(new Blob([a.data], { type: a.type })))) })
    return () => { gone = true; if (made) URL.revokeObjectURL(made) }
  }, [wallpaper?.asset])
  if (!wallpaper || !url) return undefined
  // Un voile de la couleur du thème règle l'intensité et garde le texte lisible.
  const veil = `color-mix(in srgb, var(--bg) ${Math.round((1 - wallpaper.opacity) * 100)}%, transparent)`
  return { backgroundImage: `linear-gradient(${veil}, ${veil}), url("${url}")` }
}

type Sort = 'date' | 'nom' | 'ordre'

interface Props { library: Library; beside: boolean; onOpen(pageId: string): void; onNew(folderId: string | null): void; onImport(folderId: string | null): void; onFavorite(n: Notebook): void; onClose(): void; wallpaper?: HomeWallpaper | null
  /** Cahiers de la corbeille, et la bibliothèque complète pour leurs vignettes. */
  trash: Library
  onRestore(n: Notebook): void; onPurge(ids: string[]): void; onSettings(): void
  onNewFolder(parentId: string | null): void; onRenameFolder(f: Folder): void; onDeleteFolder(f: Folder): void
  onRename(n: Notebook): void; onDelete(n: Notebook): void; onFolder(n: Notebook, folderId: string | null): void
  /** Nouvel ordre choisi à la main : les identifiants des cahiers. */
  onReorder(ids: string[]): void
  /** Documents choisis par appui long. */
  onFile(ids: string[], folderId: string | null): void; onTrash(ids: string[]): void; onCombine(ids: string[]): void
  /** Âge de la dernière copie de secours, et de quoi en faire une. */
  backup: string; onBackup(): void }

export function Home({ library, beside, onOpen, onNew, onImport, onFavorite, onClose, wallpaper, onRename, onDelete, onFolder, onReorder, trash, onRestore, onPurge, onSettings, onNewFolder, onRenameFolder, onDeleteFolder, backup, onBackup, onFile, onTrash, onCombine }: Props) {
  // Sélection par appui long, comme dans les Fichiers d'Android ; rien de choisi = pas de sélection.
  const [marked, setMarked] = useState<string[]>([])
  const [placing, setPlacing] = useState(false)
  const press = useRef<{ timer: number; x: number; y: number; done: boolean } | null>(null)
  const toggle = (id: string) => setMarked((old) => (old.includes(id) ? old.filter((x) => x !== id) : [...old, id]))
  const release = () => { if (press.current) clearTimeout(press.current.timer) }
  const holding = (id: string) => ({
    onPointerDown: (e: React.PointerEvent) => {
      release()
      const p = { timer: 0, x: e.clientX, y: e.clientY, done: false }
      p.timer = window.setTimeout(() => { p.done = true; setMarked((old) => (old.includes(id) ? old : [...old, id])); navigator.vibrate?.(30) }, 500)
      press.current = p
    },
    onPointerMove: (e: React.PointerEvent) => { if (press.current && Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > 12) release() },
    onPointerUp: release, onPointerCancel: release, onPointerLeave: release,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    // Le toucher qui termine l'appui long n'ouvre pas le document ; ensuite, toucher coche ou décoche.
    onClickCapture: (e: React.MouseEvent) => {
      const held = press.current?.done
      press.current = null
      if (!held && !marked.length) return
      e.preventDefault(); e.stopPropagation()
      if (!held) toggle(id)
    },
  })
  const backdrop = useBackdrop(wallpaper)
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<Sort>(() => (localStorage.getItem('cn:sort') as Sort) || 'date')
  const [menu, setMenu] = useState<string | null>(null)
  const [filing, setFiling] = useState(false)
  const [moving, setMoving] = useState(false)
  const [drag, setDrag] = useState<{ id: string; pointer: number; x: number; y: number; scroll: number; dx: number; dy: number; over: string } | null>(null)
  const screen = useRef<HTMLDivElement>(null)
  const choose = (s: Sort) => { setSort(s); try { localStorage.setItem('cn:sort', s) } catch { /* facultatif */ } }
  const [picked, setView] = useState<View>('all')
  // Comme dans l'Explorateur : « ← » revient à la fenêtre précédente.
  const [past, setPast] = useState<View[]>([])
  // Fenêtre du dossier : agrandie, ou réduite en une pastille au bas de l'écran.
  const [big, setBig] = useState(false)
  const [docked, setDocked] = useState<View | null>(null)
  const side = useSidePanel()
  // Un dossier supprimé ramène à toutes les notes.
  const view = ['all', 'fav', 'trash'].includes(picked) || library.folders.some((f) => f.id === picked) ? picked : 'all'
  const all = notes(library)
  const trashed = notes(trash).filter((n) => n.notebook.deletedAt)
  const inFolder = (id: string) => { const ids = folderTree(library.folders, id); return all.filter((n) => n.notebook.folderId && ids.has(n.notebook.folderId)) }
  const folder = library.folders.find((f) => f.id === view)
  const inside = folder ? library.folders.filter((f) => f.parentId === folder.id) : []
  // Un dossier ouvert montre ses propres notes ; la recherche descend dans ses sous-dossiers.
  const shown = view === 'all' ? all : view === 'fav' ? all.filter((n) => n.notebook.favorite) : view === 'trash' ? trashed : query.trim() ? inFolder(view) : all.filter((n) => n.notebook.folderId === view)
  const title = view === 'all' ? 'Toutes mes notes' : view === 'fav' ? 'Favoris' : view === 'trash' ? 'Corbeille' : folderLabel(library.folders, library.folders.find((f) => f.id === view)!)
  function show(v: View, remember = true) {
    if (remember && v !== view) setPast([...past, view])
    setView(v); setMoving(false); setMarked([]); setQuery(''); if (innerWidth <= 900) side.setOpen(false)
    screen.current?.scrollTo({ top: 0 })
  }
  const back = () => { setPast(past.slice(0, -1)); show(past[past.length - 1] ?? 'all', false) }
  const path: Folder[] = []
  for (let f = folder; f; f = library.folders.find((x) => x.id === f!.parentId)) path.unshift(f)
  const dockedFolder = library.folders.find((f) => f.id === docked)
  const leave = () => { setPast([]); setBig(false); show('all', false) }
  const tiles = (list: Folder[], parentId: string | null) => (
    <div className="folder-grid" data-testid="folders">
      {list.map((f) => (
        <button key={f.id} className="folder-tile" style={{ ['--c' as string]: TINTS[list.indexOf(f) % TINTS.length] }} onClick={() => show(f.id)}>
          <b>{f.name}</b><small>{inFolder(f.id).length} note{inFolder(f.id).length > 1 ? 's' : ''}</small>
          {/* La part de toutes les notes rangée dans ce dossier. */}
          <i className="share" title="Part de vos notes rangées ici"><u style={{ width: `${all.length ? (100 * inFolder(f.id).length) / all.length : 0}%` }} /></i>
        </button>
      ))}
      <button className="folder-tile folder-new" onClick={() => onNewFolder(parentId)}><span aria-hidden="true">＋</span><b>Nouveau dossier</b></button>
    </div>
  )
  const word = fold(query.trim())
  const found = new Set(search(library, query).map((r) => r.notebook.id))
  const arrange = (list: typeof all) => {
    const out = list.slice()
    if (sort === 'nom') out.sort((a, b) => a.notebook.name.localeCompare(b.notebook.name, 'fr'))
    // Un cahier créé depuis le dernier rangement passe en tête.
    if (sort === 'ordre') out.sort((a, b) => (a.notebook.order ?? -1) - (b.notebook.order ?? -1))
    return out
  }
  const listed = arrange(word && view !== 'trash' ? shown.filter((n) => found.has(n.notebook.id)) : shown)
  // Le travail récent d'abord, au-dessus des dossiers ; chaque note n'apparaît qu'une fois.
  const split = view === 'all' && sort === 'date' && !word && !moving
  const recent = split ? listed.slice(0, 5) : [], others = split ? listed.slice(5) : listed

  /** Range la partie affichée sans déranger la place des autres cahiers. */
  function reorder(ids: string[]) {
    const part = new Set(ids), queue = ids.slice()
    onReorder(arrange(all).map((n) => (part.has(n.notebook.id) ? queue.shift()! : n.notebook.id)))
  }
  const chosen = all.find((n) => n.notebook.id === menu)?.notebook
  const folderName = (id: string | null) => { const f = library.folders.find((x) => x.id === id); return f && folderLabel(library.folders, f) }

  /** Mode « déplacer » : la liste entière, dans son ordre actuel, qui devient « mon ordre ». */
  function startMoving() {
    setMenu(null); setQuery(''); setMoving(true)
    reorder(listed.map((n) => n.notebook.id))
    choose('ordre')
    screen.current?.scrollTo({ top: 0 })
  }
  function stopMoving() { setMoving(false); setDrag(null) }

  // La carte suit le stylet ; en la lâchant sur une autre, elle prend sa place.
  const grab = (id: string) => (e: React.PointerEvent) => {
    if (drag) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    setDrag({ id, pointer: e.pointerId, x: e.clientX, y: e.clientY, scroll: screen.current!.scrollTop, dx: 0, dy: 0, over: id })
  }
  function follow(e: React.PointerEvent) {
    if (!drag || e.pointerId !== drag.pointer) return
    const view = screen.current!, edge = view.getBoundingClientRect()
    // Près du haut ou du bas, la liste défile pour atteindre les autres cartes.
    if (e.clientY > edge.bottom - 70) view.scrollTop += 14
    else if (e.clientY < edge.top + 70) view.scrollTop -= 14
    const under = document.elementsFromPoint(e.clientX, e.clientY).map((el) => (el as HTMLElement).dataset.note).find((id) => id && id !== drag.id)
    setDrag({ ...drag, dx: e.clientX - drag.x, dy: e.clientY - drag.y + view.scrollTop - drag.scroll, over: under ?? drag.id })
  }
  function drop(e: React.PointerEvent) {
    if (!drag || e.pointerId !== drag.pointer) return
    if (e.type === 'pointerup' && drag.over !== drag.id) {
      const ids = listed.map((n) => n.notebook.id), to = ids.indexOf(drag.over)
      ids.splice(ids.indexOf(drag.id), 1)
      ids.splice(to, 0, drag.id)
      reorder(ids)
    }
    setDrag(null)
  }

  const movable = (n: (typeof all)[number]) => (
    <div key={n.notebook.id} data-note={n.notebook.id} data-testid="movable"
      className={'note-card movable' + (drag?.id === n.notebook.id ? ' held' : drag?.over === n.notebook.id ? ' target' : '')}
      style={drag?.id === n.notebook.id ? { transform: `translate(${drag.dx}px, ${drag.dy}px)` } : undefined}
      onPointerDown={grab(n.notebook.id)} onPointerMove={follow} onPointerUp={drop} onPointerCancel={drop} onContextMenu={(e) => e.preventDefault()}>
      <div className="open">
        <Thumb page={n.cover} />
        <b>{n.notebook.name}</b>
        <small>{n.count} page{n.count > 1 ? 's' : ''}</small>
      </div>
    </div>
  )

  const card = (n: (typeof all)[number]) => (
    <div className={marked.includes(n.notebook.id) ? 'note-card holdable marked' : 'note-card holdable'} key={n.notebook.id} {...holding(n.notebook.id)}>
      <button className="open" aria-pressed={marked.length ? marked.includes(n.notebook.id) : undefined} onClick={() => onOpen(n.page.id)}>
        <Thumb page={n.cover} />
        <b>{n.notebook.name}</b>
        <small>{when(n.at)} · {n.count} page{n.count > 1 ? 's' : ''}{folderName(n.notebook.folderId) ? ` · 📁 ${folderName(n.notebook.folderId)}` : ''}</small>
      </button>
      <button className="dots" aria-label={`Options : ${n.notebook.name}`} title="Déplacer, renommer, supprimer" onClick={() => setMenu(n.notebook.id)}>⋮</button>
      <button className="star" aria-label={`Favori : ${n.notebook.name}`} aria-pressed={n.notebook.favorite} onClick={() => onFavorite(n.notebook)}>{n.notebook.favorite ? '★' : '☆'}</button>
    </div>
  )

  const binned = (n: (typeof all)[number]) => (
    <div className="note-card" key={n.notebook.id} data-testid="binned">
      <div className="open">
        <Thumb page={n.cover} />
        <b>{n.notebook.name}</b>
        <small>Supprimé {when(n.notebook.deletedAt!)} · {n.count} page{n.count > 1 ? 's' : ''}</small>
      </div>
      <button aria-label={`Restaurer ${n.notebook.name}`} onClick={() => onRestore(n.notebook)}>↩ Restaurer</button>
      <button className="danger" aria-label={`Supprimer définitivement ${n.notebook.name}`} onClick={() => onPurge([n.notebook.id])}>Supprimer définitivement</button>
    </div>
  )

  return (
    <div className={'home' + (beside ? ' beside' : '') + (backdrop ? ' pictured' : '')} style={{ ...backdrop, ...(side.width ? { ['--side' as string]: `${side.width}px` } : {}) }} data-testid="home">
      {side.open && (
        <HomeSide view={view} folders={library.folders} onView={show} onSettings={onSettings} onNewFolder={onNewFolder} onRenameFolder={onRenameFolder} onDeleteFolder={onDeleteFolder}
          counts={{ all: all.length, fav: all.filter((n) => n.notebook.favorite).length, trash: trashed.length, folder: (id) => inFolder(id).length }} />
      )}
      <Grip panel={side} min={180} label="les dossiers" />
      <div className="home-main" ref={screen}>
      <div className="home-head">
        <button aria-label="Afficher les dossiers" aria-pressed={side.open} onClick={() => side.choose(!side.open)}>☰</button>
        <h1>Mes notes</h1>
        <input type="search" aria-label="Chercher dans mes notes" placeholder="Chercher dans mes notes" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button onClick={() => onImport(folder?.id ?? null)}><Icon name="imp" size={18} />Importer</button>
        <button onClick={onClose}>Reprendre</button>
      </div>
      {moving && (
        <div className="moving-bar" role="status">
          <span>✋ Glissez une carte avec le stylet, puis lâchez-la à sa nouvelle place.</span>
          <button className="primary" onClick={stopMoving}>Terminé</button>
        </div>
      )}
      {marked.length > 0 && (
        <div className="moving-bar selection-bar" role="toolbar" aria-label="Documents sélectionnés">
          <span role="status">{marked.length} sélectionné{marked.length > 1 ? 's' : ''}</span>
          <div className="sci-row">
            <button className="primary" onClick={() => setPlacing(true)}>📁 Déplacer</button>
            <button disabled={marked.length < 2} onClick={() => { onCombine(marked); setMarked([]) }}>📚 Combiner</button>
            <button className="danger" onClick={() => { onTrash(marked); setMarked([]) }}>🗑 Corbeille</button>
            <button onClick={() => setMarked(listed.map((n) => n.notebook.id))}>Tout sélectionner</button>
            <button onClick={() => setMarked([])}>Annuler</button>
          </div>
        </div>
      )}
      {placing && <FolderPicker folders={library.folders} start={folder?.id ?? null} verb="Déplacer ici" onCancel={() => setPlacing(false)} onPick={(id) => { onFile(marked, id); setPlacing(false); setMarked([]) }} />}
      <div className={folder ? (big ? 'explorer big' : 'explorer') : undefined} key={folder?.id ?? 'liste'}>
      {folder && (
        <nav className="explorer-bar" aria-label="Fenêtre du dossier">
          <button aria-label="Fenêtre précédente" onClick={back}>←</button>
          <button aria-label="Dossier parent" onClick={() => show(folder.parentId ?? 'all')}>↑</button>
          <div className="crumbs">
            <button onClick={() => show('all')}>Mes notes</button>
            {path.map((f) => <span key={f.id}>› <button aria-current={f.id === view ? 'location' : undefined} onClick={() => show(f.id)}>{f.name}</button></span>)}
          </div>
          <div className="window-buttons">
            <button aria-label="Réduire la fenêtre" title="Réduire" onClick={() => { setDocked(folder.id); leave() }}>─</button>
            <button aria-label={big ? 'Restaurer la fenêtre' : 'Agrandir la fenêtre'} title={big ? 'Restaurer' : 'Agrandir'} onClick={() => setBig(!big)}>{big ? '❐' : '□'}</button>
            <button className="close" aria-label="Fermer la fenêtre" title="Fermer" onClick={leave}>✕</button>
          </div>
        </nav>
      )}
      {folder && !moving && (
        <button className="primary import-here" onClick={() => onImport(folder.id)}>📥 Importer dans ce dossier</button>
      )}
      {folder && !word && !moving && tiles(inside, folder.id)}
      <div data-testid="all-notes">
      {recent.length > 0 && (
        <>
          <div className="recents" data-testid="recent">
            <section>
              <h2>Reprendre où vous en étiez</h2>
              <div className={'hero' + (recent[0].cover.pdf || recent[0].cover.bg || recent[0].cover.elements.some((e) => e.type === 'image') ? '' : ' blueprint')}>{card(recent[0])}</div>
            </section>
            {recent.length > 1 && (
              <section>
                <h2>Récentes</h2>
                <div className="rows">{recent.slice(1).map(card)}</div>
              </section>
            )}
          </div>
        </>
      )}
      {!word && !moving && view === 'all' && (
        <>
          <h2>Mes dossiers</h2>
          {tiles(library.folders.filter((f) => !f.parentId), null)}
        </>
      )}
      <div className="home-title" hidden={split && !others.length && listed.length < 2}>
        <h2>{word && view !== 'trash' ? `${listed.length} résultat(s)` : !split ? `${title} (${shown.length})` : others.length ? `Autres notes (${others.length})` : ''}</h2>
        {view === 'trash' ? (
          trashed.length > 0 && <button onClick={() => onPurge(trashed.map((n) => n.notebook.id))}>Vider la corbeille</button>
        ) : (
          <div className="sci-row">
            {!moving && listed.length > 1 && !word && <button onClick={startMoving}>✋ Ranger</button>}
            <button onClick={() => choose(sort === 'date' ? 'nom' : sort === 'nom' ? 'ordre' : 'date')}>Trier : {sort === 'ordre' ? 'mon ordre' : sort}</button>
          </div>
        )}
      </div>
      <div className="grid">{others.map(view === 'trash' ? binned : moving ? movable : card)}</div>
      </div>
      {!shown.length && <p className="empty">{view === 'trash' ? 'La corbeille est vide.' : view === 'fav' ? 'Touchez ☆ sur une carte pour la retrouver ici.' : 'Aucune note dans ce dossier.'}</p>}
      </div>
      {chosen && (
        <div className="overlay" onClick={(e) => { if (e.target === e.currentTarget) setMenu(null) }}>
          <div className="dialog card-menu" role="dialog" aria-modal="true" aria-label={`Options de ${chosen.name}`}>
            <h2>{chosen.name}</h2>
            <button onClick={startMoving}>✋ Déplacer</button>
            {library.folders.length > 0 && (
              <button onClick={() => setFiling(true)}>📁 Ranger dans un dossier{folderName(chosen.folderId) ? ` (${folderName(chosen.folderId)})` : ''}</button>
            )}
            {filing && <FolderPicker folders={library.folders} start={chosen.folderId} onCancel={() => setFiling(false)} onPick={(id) => { setFiling(false); setMenu(null); onFolder(chosen, id) }} />}
            <button onClick={() => { setMenu(null); onRename(chosen) }}>✏️ Renommer</button>
            <button className="danger" onClick={() => { setMenu(null); onDelete(chosen) }}>🗑 Supprimer</button>
            <button className="primary" onClick={() => setMenu(null)}>Terminé</button>
          </div>
        </div>
      )}
      </div>
      {dockedFolder && view !== docked && (
        <button className="dock" aria-label={`Rouvrir la fenêtre ${folderLabel(library.folders, dockedFolder)}`} onClick={() => { show(dockedFolder.id); setDocked(null) }}>📁 {folderLabel(library.folders, dockedFolder)}</button>
      )}
      {view !== 'trash' && !moving && <button className="compose" aria-label="＋ Nouvelle note" title="Nouvelle note" onClick={() => onNew(['all', 'fav'].includes(view) ? null : view)}><Icon name="plus" size={20} />Nouvelle note</button>}
      <div className="title-block">
        <span><u>Projet</u>Génie civil</span>
        <span><u>Notes</u>{all.length}</span>
        <span><u>Date</u>{new Date().toLocaleDateString('fr-FR')}</span>
        <span className="backup">Dernière copie de secours : {backup}<button onClick={onBackup}>Sauvegarder</button></span>
      </div>
    </div>
  )
}
