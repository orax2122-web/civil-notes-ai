import { useEffect, useRef, useState } from 'react'
import { getAsset } from './db'
import { renderPage } from './export'
import { fold, search, type Library, type Notebook, type Page } from './model'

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

interface Props { library: Library; beside: boolean; onOpen(pageId: string): void; onNew(): void; onImport(): void; onFavorite(n: Notebook): void; onClose(): void; wallpaper?: HomeWallpaper | null }

export function Home({ library, beside, onOpen, onNew, onImport, onFavorite, onClose, wallpaper }: Props) {
  const backdrop = useBackdrop(wallpaper)
  const [query, setQuery] = useState('')
  const [byName, setByName] = useState(false)
  const all = notes(library)
  const word = fold(query.trim())
  const found = new Set(search(library, query).map((r) => r.notebook.id))
  const listed = (word ? all.filter((n) => found.has(n.notebook.id)) : all).slice()
  if (byName) listed.sort((a, b) => a.notebook.name.localeCompare(b.notebook.name, 'fr'))

  const card = (n: (typeof all)[number]) => (
    <div className="note-card" key={n.notebook.id}>
      <button className="open" onClick={() => onOpen(n.page.id)}>
        <Thumb page={n.cover} />
        <b>{n.notebook.name}</b>
        <small>{when(n.at)} · {n.count} page{n.count > 1 ? 's' : ''}</small>
      </button>
      <button className="star" aria-label={`Favori : ${n.notebook.name}`} aria-pressed={n.notebook.favorite} onClick={() => onFavorite(n.notebook)}>{n.notebook.favorite ? '★' : '☆'}</button>
    </div>
  )

  return (
    <div className={'home' + (beside ? ' beside' : '') + (backdrop ? ' pictured' : '')} style={backdrop} data-testid="home">
      <div className="home-head">
        <h1>Mes notes</h1>
        <input type="search" aria-label="Chercher dans mes notes" placeholder="Chercher dans mes notes" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button onClick={onImport}>📥 Importer</button>
        <button className="primary" onClick={onNew}>＋ Nouvelle note</button>
        <button onClick={onClose}>Reprendre</button>
      </div>
      {!word && (
        <>
          <h2>Récentes</h2>
          <div className="recent" data-testid="recent">{all.slice(0, 4).map(card)}</div>
        </>
      )}
      <div className="home-title">
        <h2>{word ? `${listed.length} résultat(s)` : `Toutes mes notes (${all.length})`}</h2>
        <button onClick={() => setByName(!byName)}>Trier : {byName ? 'nom' : 'date'}</button>
      </div>
      <div className="grid" data-testid="all-notes">{listed.map(card)}</div>
    </div>
  )
}
