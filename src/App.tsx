import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Canvas, type Area, type CanvasHandle, type Settings, type Tool } from './Canvas'
import { diff, load, write } from './db'
import { DEFAULT_PAPER, MM, TEMPLATES, mergeById, mergeLibrary, newPage, parseBackup, search, uid, withoutTrash, BOOKMARK_COLORS, NOTE_COLORS, type Element, type Folder, type ImageElement, type Library, type Notebook, type Page, type Paper, type Template } from './model'
import { canChoosePlace, saveFile } from './files'
import { capture, exportPdf, pngBytes, renderPage } from './export'
import { lift, liftable, orientDocument, orientationOf, setOrientation, turnPage } from './orient'
import { imageFor, addAsset, preparePhoto, readPdf } from './assets'
import { makeBackup, restoreAssets } from './backup'
import { ImageEditor } from './ImageEditor'
import { Calculator } from './Calculator'
import { SearchWindow } from './SearchWindow'
import { PagesPanel } from './PagesPanel'
import { Home, type HomeWallpaper } from './Home'
import { bounds } from './geometry'
import { THEMES } from './themes'
import { beforeHandOver, isOwner } from './single'
import { programFolders } from './program'
import { ImportWindow } from './ImportWindow'
import { MergeDialog, type MergePart } from './Merge'
import { Grip, useWidth } from './Grip'
import { RecordingItem, clock, useRecorder } from './Audio'
import { SciModule } from './sci/SciModule'
import { Icon, type IconName } from './Icon'
import { SaveAs } from './SaveAs'
import { FileCard } from './FileCard'
import { TextEditor } from './TextEditor'
import { drawImage } from './render'
import { writePassages } from './office/edit'
import { fileSize, isText, textPages } from './anyfile'
import { jpegOf, renderDocx } from './office/docx'
import { toDocx, toPptx, toXlsx, type PageImage } from './office/write'
import { applyEdits, readCsv, readXlsx, toCsv, writeXlsx } from './office/xlsx'
import { backupAge, canShare, lastBackup, markBackup, needsBackup, shareFile } from './safety'
import { ToolDialog, type Result, type ToolKind } from './eng/Tools'
import { SheetView, decodeText, isCsv } from './SheetView'
import { getAsset } from './db'
import { renderPptx } from './office/pptx'
import { sheetPages } from './office/sheetpages'
import { Diagnostic } from './Diagnostic'

const COLORS = ['#111827', '#1d4ed8', '#dc2626', '#15803d', '#7c3aed', '#facc15']
const TOOLS: [Tool, IconName, string][] = [
  ['ball', 'pen', 'Stylo'], ['fountain', 'plume', 'Stylo plume'], ['pencil', 'crayon', 'Crayon'], ['highlighter', 'sur', 'Surligneur'],
  ['eraser', 'gomme', 'Gomme'], ['lasso', 'lasso', 'Sélection'], ['line', 'line', 'Droite'], ['rect', 'rect', 'Rectangle'], ['ellipse', 'ellipse', 'Ellipse'],
  ['text', 'text', 'Texte'], ['comment', 'comment', 'Commentaire'], ['hand', 'hand', 'Déplacer la page'], ['capture', 'scissors', 'Capture de zone'],
]
/** Nom écrit sous l'icône, quand le nom complet est trop long. */
const SHORT: Partial<Record<Tool, string>> = { fountain: 'Plume', lasso: 'Lasso', hand: 'Main', capture: 'Capture' }
const FORMATS: Record<string, [number, number]> = { A5: [148, 210], A4: [210, 297], A3: [297, 420], Lettre: [216, 279] }

type Dialog =
  | { kind: 'name'; title: string; value: string; ok(v: string): void }
  | { kind: 'confirm'; title: string; ok(): void }
  | { kind: 'paper' }
  | { kind: 'orient' }
  | { kind: 'goto' }
  | { kind: 'saveas' }
  | { kind: 'capture'; image: HTMLCanvasElement; url: string; whole?: boolean }
  | { kind: 'sheetmode'; name: string; choose(mode: 'pdf' | 'table' | null): void }
  | { kind: 'comment'; at: [number, number]; old?: Element }
  | { kind: 'note'; id: string }
  | { kind: 'bookmarks' }
  | { kind: 'audio' }
  | { kind: 'pdftext'; text: string; title?: string }
  | null

/** Si l'ouverture traîne, on dit quoi faire plutôt que d'attendre sans fin. */
function Loading() {
  const [slow, setSlow] = useState(false)
  useEffect(() => { const t = setTimeout(() => setSlow(true), 6000); return () => clearTimeout(t) }, [])
  return (
    <div className="loading">
      <p>Chargement…</p>
      {slow && <>
        <p><b>C’est plus long que prévu. Vos notes ne sont pas effacées.</b></p>
        <p>Fermez toutes les fenêtres et tous les onglets de Civil Notes AI (bouton « Récents » de la tablette), puis rouvrez l’application. N’effacez pas les données du site.</p>
        <button onClick={() => location.reload()}>Réessayer</button>
      </>}
    </div>
  )
}

function firstLibrary(): Library {
  const id = uid(), page = newPage(id)
  return { folders: [], pages: [page], notebooks: [{ id, name: 'Mon premier cahier', folderId: null, favorite: false, pageIds: [page.id], updatedAt: Date.now() }] }
}

const pref = <T,>(key: string, fallback: T): T => {
  try { return JSON.parse(localStorage.getItem('cn:' + key)!) ?? fallback } catch { return fallback }
}
const setPref = (key: string, v: unknown) => { try { localStorage.setItem('cn:' + key, JSON.stringify(v)) } catch { /* facultatif */ } }

const isImage = (f: File) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp|avif)$/i.test(f.name)

export default function App() {
  const [full, setLib] = useState<Library | null>(null)
  const lib = useMemo(() => full && withoutTrash(full), [full])
  const libRef = useRef<Library>({ folders: [], notebooks: [], pages: [] })
  const [pageId, setPageId] = useState<string>(pref('page', ''))
  const [status, setStatus] = useState<'ok' | 'saving' | 'error'>('ok')
  const [settings, setSettings] = useState<Settings>(() => ({ tool: 'ball', color: COLORS[0], size: 2.5, eraser: 18, finger: true, autoShape: true, ruler: false, ...pref('settings', {}) }))
  const [dark, setDark] = useState<boolean>(() => pref('dark', matchMedia('(prefers-color-scheme: dark)').matches))
  const [side, setSide] = useState(() => innerWidth > 900)
  const [query, setQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const [homeAtStart, setHomeAtStart] = useState<boolean>(() => pref('home', true))
  const [home, setHome] = useState<boolean>(() => pref('home', true))
  const [keyword, setKeyword] = useState('')
  const [dialog, setDialog] = useState<Dialog>(null)
  const [selected, setSelected] = useState(0)
  const [notice, setNotice] = useState('')
  const [diag, setDiag] = useState(false)
  const [merging, setMerging] = useState(false)
  const [mergeStart, setMergeStart] = useState<string[]>([])
  // Modification d'un fichier importé : fenêtre du texte, ou passage encadré à remplacer.
  const [retouch, setRetouch] = useState(false)
  const [correction, setCorrection] = useState<Area | null>(null)
  const covering = useRef(false)
  const toolBefore = useRef<Tool>('hand')
  useEffect(() => { if (settings.tool !== 'capture') covering.current = false }, [settings.tool])
  // Dernier tracé fait avec un instrument, qu'on propose de déplacer ; puis l'outil à reprendre.
  const [traced, setTraced] = useState<string | null>(null)
  const resume = useRef<Tool | null>(null)
  const hadSelection = useRef(false)
  useEffect(() => {
    if (hadSelection.current && !selected && resume.current) {
      const tool = resume.current
      resume.current = null
      setSettings((s) => (s.tool === 'lasso' ? { ...s, tool } : s))
    }
    hadSelection.current = selected > 0
  }, [selected])
  // Dossier choisi pour la copie ; « undefined » : le même que l'original.
  const [copyFolder, setCopyFolder] = useState<string | null | undefined>(undefined)
  useEffect(() => setCopyFolder(undefined), [dialog?.kind])
  const [fullscreen, setFullscreen] = useState(false)
  useEffect(() => {
    const follow = () => setFullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', follow)
    return () => document.removeEventListener('fullscreenchange', follow)
  }, [])
  // Fichiers choisis, montrés avant d'être importés ; et le dossier d'où l'on a demandé l'importation.
  const [incoming, setIncoming] = useState<File[] | null>(null)
  const importFolder = useRef<string | null>(null)
  const [calc, setCalc] = useState(false)
  const [sci, setSci] = useState(false)
  const [sciRequest, setSciRequest] = useState<{ section: 'formulas'; at: number } | null>(null)
  const [backedUp, setBackedUp] = useState(lastBackup)
  const [remind, setRemind] = useState(true)
  const [tool, setTool] = useState<ToolKind | null>(null)
  const [sizing, setSizing] = useState<{ tool: Tool; left: number; top: number } | null>(null)
  const press = useRef<{ timer?: number; long?: boolean }>({})
  const [ribbon, setRibbon] = useState<'home' | 'insert' | 'tools' | 'view' | 'options'>('home')
  // Sur « Mes notes », les outils restent repliés tant qu'on ne touche pas un onglet.
  const [band, setBand] = useState(false)
  const [tab, setTab] = useState<'file' | 'books'>('books')
  const [editImage, setEditImage] = useState<ImageElement | null>(null)
  const photoInput = useRef<HTMLInputElement>(null)
  const imageInput = useRef<HTMLInputElement>(null)
  const wallpaperInput = useRef<HTMLInputElement>(null)
  const lastPen = useRef<Tool>('ball')
  const officeInput = useRef<HTMLInputElement>(null)
  const history = useRef(new Map<string, { undo: Element[][]; redo: Element[][] }>())
  const canvas = useRef<CanvasHandle>(null)
  const file = useRef<HTMLInputElement>(null)
  const pending = useRef(0)

  /** Toute modification passe ici : mise à jour de l'écran puis écriture immédiate sur l'appareil. */
  function mutate(fn: (l: Library) => Library) {
    // Une autre fenêtre a pris la main : celle-ci ne doit plus rien écrire.
    if (!isOwner()) return
    const prev = libRef.current, next = fn(prev)
    libRef.current = next
    setLib(next)
    const changes = diff(prev, next)
    pending.current++
    setStatus('saving')
    // Les transactions IndexedDB s'exécutent dans leur ordre de création : pas besoin de file d'attente.
    write(changes).then(
      () => { if (!--pending.current) setStatus((s) => (s === 'error' ? s : 'ok')) },
      () => { pending.current--; setStatus('error') },
    )
  }

  useEffect(() => {
    let stop = false
    load().then(
      (l) => {
        if (stop) return
        if (l.notebooks.length) { libRef.current = l; setLib(l) } else mutate(() => firstLibrary())
        // Les dossiers du programme sont créés une seule fois : ceux qu'on supprime ne reviennent pas.
        try {
          if (!localStorage.getItem('cn:program')) {
            mutate((old) => ({ ...old, folders: mergeById(old.folders, programFolders()) }))
            localStorage.setItem('cn:program', '1')
          }
        } catch { /* stockage refusé */ }
        navigator.storage?.persist?.().catch(() => {})
      },
      () => { if (!stop) { libRef.current = firstLibrary(); setLib(libRef.current); setStatus('error') } },
    )
    return () => { stop = true }
  }, [])

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (pending.current) e.preventDefault() }
    addEventListener('beforeunload', warn)
    return () => removeEventListener('beforeunload', warn)
  }, [])

  useEffect(() => { setPref('settings', settings) }, [settings])
  useEffect(() => { setPref('home', homeAtStart) }, [homeAtStart])
  useEffect(() => { setPref('dark', dark); document.documentElement.dataset.theme = dark ? 'dark' : 'light' }, [dark])
  const [clip, setClip] = useState<Element[]>([])
  const [homeWallpaper, setHomeWallpaper] = useState<HomeWallpaper | null>(() => pref('homeWallpaper', null))
  useEffect(() => { setPref('homeWallpaper', homeWallpaper) }, [homeWallpaper])
  const [palette, setPalette] = useState<string>(() => pref('palette', 'slate'))
  const [darkPaper, setDarkPaper] = useState<boolean>(() => pref('darkPaper', false))
  useEffect(() => { setPref('palette', palette); document.documentElement.dataset.palette = palette }, [palette])
  useEffect(() => { setPref('darkPaper', darkPaper); document.documentElement.dataset.paper = darkPaper ? 'dark' : 'light' }, [darkPaper])
  useEffect(() => { if (pageId) setPref('page', pageId) }, [pageId])

  const page = lib?.pages.find((p) => p.id === pageId) ?? lib?.pages.find((p) => p.id === lib.notebooks[0]?.pageIds[0])
  const notebook = lib?.notebooks.find((n) => n.id === page?.notebookId)
  const officeKind = /\.docx$/i.test(page?.bg?.name ?? '') ? 'docx' : /\.pptx$/i.test(page?.bg?.name ?? '') ? 'pptx' : undefined
  const imagePage = /\.(jpe?g|png|webp|gif|bmp|avif|svg)$/i.test(page?.bg?.name ?? '')

  const patchPage = (id: string, patch: Partial<Page>) => mutate((l) => ({ ...l, pages: l.pages.map((p) => (p.id === id ? { ...p, ...patch, updatedAt: Date.now() } : p)) }))
  const patchNotebook = (id: string, patch: Partial<Notebook>) => mutate((l) => ({ ...l, notebooks: l.notebooks.map((n) => (n.id === id ? { ...n, ...patch, updatedAt: Date.now() } : n)) }))
  const patchFolder = (id: string, patch: Partial<Folder>) => mutate((l) => ({ ...l, folders: l.folders.map((f) => (f.id === id ? { ...f, ...patch, updatedAt: Date.now() } : f)) }))

  function changeElements(elements: Element[], id = page?.id) {
    const page = libRef.current.pages.find((p) => p.id === id)
    if (!page) return
    const h = history.current.get(page.id) ?? { undo: [], redo: [] }
    h.undo = [...h.undo.slice(-99), page.elements]; h.redo = []
    history.current.set(page.id, h)
    patchPage(page.id, { elements })
  }

  function step(from: 'undo' | 'redo') {
    const h = page && history.current.get(page.id)
    const next = h?.[from].pop()
    if (!page || !h || !next) return
    h[from === 'undo' ? 'redo' : 'undo'].push(page.elements)
    canvas.current?.deselect()
    patchPage(page.id, { elements: next })
  }

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); setDialog({ kind: 'saveas' }); return }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); setSearching(true); return }
      if ((e.target as HTMLElement).matches('input,textarea,select') || dialog) return
      const k = e.key.toLowerCase()
      if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); step(e.shiftKey ? 'redo' : 'undo') }
      else if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); step('redo') }
      else if (k === 'delete' || k === 'backspace') canvas.current?.remove()
      else if (!e.ctrlKey && !e.metaKey) {
        const tool = ({ p: 'ball', h: 'highlighter', e: 'eraser', s: 'lasso', t: 'text' } as Record<string, Tool>)[k]
        if (tool) setSettings((s) => ({ ...s, tool }))
      }
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  })

  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(''), 5000)
    return () => clearTimeout(t)
  }, [notice])

  const recorder = useRecorder((pageId, recording) => {
    const target = libRef.current.pages.find((p) => p.id === pageId) ?? libRef.current.pages[0]
    patchPage(target.id, { audio: [...(target.audio ?? []), recording] })
    setNotice('Enregistrement ajouté à la page.')
  }, setNotice)

  // Volet des pages : ouvert de lui-même pour un document importé de plusieurs pages.
  const isDocument = !!notebook && notebook.pageIds.length > 1 && !!lib?.pages.some((p) => p.notebookId === notebook.id && (p.pdf || p.bg))
  const [pagesOpen, setPagesOpen] = useState(false)
  // Réglages d'affichage gardés sur la tablette.
  const [warm, setWarm] = useState(() => localStorage.getItem('cn:warm') === 'true')
  const [spread, setSpread] = useState(() => localStorage.getItem('cn:spread') === 'true')
  useEffect(() => { localStorage.setItem('cn:warm', String(warm)); localStorage.setItem('cn:spread', String(spread)) }, [warm, spread])
  /** Mode lecture : le document seul à l'écran ; un doigt ou le stylet le font défiler sans rien écrire. */
  const [reading, setReading] = useState(false)
  const beforeReading = useRef<{ tool: Tool; full: boolean } | null>(null)
  function read(on: boolean) {
    setReading(on)
    if (on) {
      beforeReading.current = { tool: settings.tool, full: !!document.fullscreenElement }
      setSci(false); setSettings((s) => ({ ...s, tool: 'hand' })); canvas.current?.deselect()
      if (document.fullscreenEnabled && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {})
    } else {
      const before = beforeReading.current
      if (before) setSettings((s) => ({ ...s, tool: before.tool }))
      if (before && !before.full && document.fullscreenElement) document.exitFullscreen().catch(() => {})
    }
  }
  useEffect(() => {
    setPagesOpen(isDocument)
    if (isDocument) setSide(false)
  }, [notebook?.id, isDocument])

  // La poignée du bord gauche agit sur le volet affiché : les cahiers, ou les pages d'un document.
  const sideWidth = useWidth('cn:sideWidth'), pagesWidth = useWidth('cn:pagesWidth')
  const lastPanel = useRef<'side' | 'pages'>('side')
  useEffect(() => { lastPanel.current = isDocument ? 'pages' : 'side' }, [notebook?.id, isDocument])
  if (side) lastPanel.current = 'side'
  else if (pagesOpen) lastPanel.current = 'pages'
  const showPanel = (value: boolean) => {
    const pages = lastPanel.current === 'pages'
    if (!value) { setSide(false); setPagesOpen(false) }
    else if (pages) { setSide(false); setPagesOpen(true) }
    else { setSide(true); setTab('books') }
  }

  // Avant de céder la place à une autre fenêtre : finir le texte en cours, l'audio et les écritures.
  useEffect(() => beforeHandOver(async () => {
    (document.activeElement as HTMLElement | null)?.blur()
    await new Promise((r) => setTimeout(r, 50))
    await recorder.finish()
    for (let i = 0; pending.current && i < 100; i++) await new Promise((r) => setTimeout(r, 50))
  }))

  if (!lib || !page || !notebook) return <Loading />
  const byId = new Map(lib.pages.map((p) => [p.id, p]))
  const stack = notebook.pageIds.flatMap((id) => byId.get(id) ?? [])

  const index = notebook.pageIds.indexOf(page.id)
  const pickFiles = (folderId: string | null = null) => { importFolder.current = folderId; officeInput.current!.click() }
  const togglePanel = (name: 'file' | 'books') => { setSide(!(side && tab === name)); setTab(name) }
  const group = (label: string, children: ReactNode) => <div className="group"><div>{children}</div><small>{label}</small></div>
  const command = (icon: IconName, label: string, run: () => void) => <button className="command" onClick={run}><Icon name={icon} />{label}</button>
  /** Réglette avec boutons − et + et un aperçu de la taille. */
  const slider = (label: string, value: number, min: number, max: number, step: number, change: (v: number) => void, dot: number, color?: string) => (
    <div className="slider">
      <button aria-label={`${label} : diminuer`} disabled={value <= min} onClick={() => change(Math.max(min, value - step))}>−</button>
      <input type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={(e) => change(+e.target.value)} />
      <button aria-label={`${label} : augmenter`} disabled={value >= max} onClick={() => change(Math.min(max, value + step))}>+</button>
      <output>{String(value).replace('.', ',')}</output>
      <span className="dot" aria-hidden="true"><i style={{ width: dot, height: dot, background: color, border: color ? 'none' : '1px solid var(--fg, #475569)' }} /></span>
    </div>
  )
  const SIZED: Tool[] = ['ball', 'fountain', 'pencil', 'highlighter', 'eraser', 'line', 'rect', 'ellipse']
  /** Appui long (ou clic droit) : choisit l'outil et ouvre son réglage de taille. */
  const openSizing = (id: Tool, button: HTMLElement) => {
    clearTimeout(press.current.timer)
    press.current.long = true
    const r = button.getBoundingClientRect()
    set({ tool: id })
    setSizing({ tool: id, left: Math.max(8, Math.min(r.left, innerWidth - 310)), top: r.bottom + 6 })
  }
  const toolButtons = (...ids: Tool[]) => ids.map((id) => {
    const [, icon, label] = TOOLS.find(([t]) => t === id)!, sized = SIZED.includes(id)
    const release = () => clearTimeout(press.current.timer)
    return (
      <button key={id} title={sized ? `${label} (appui long : taille)` : label} aria-label={label} aria-pressed={settings.tool === id}
        onPointerDown={(e) => {
          press.current.long = false
          const button = e.currentTarget
          if (sized) press.current.timer = window.setTimeout(() => openSizing(id, button), 500)
        }}
        onPointerUp={release} onPointerLeave={release} onPointerCancel={release}
        onContextMenu={(e) => { e.preventDefault(); if (sized) openSizing(id, e.currentTarget) }}
        onClick={() => { if (press.current.long) { press.current.long = false; return } setSizing(null); set({ tool: id }) }}><Icon name={icon} /><span aria-hidden="true">{SHORT[id] ?? label}</span></button>
    )
  })
  const open = (id: string) => { setPageId(id); setHome(false); setQuery(''); if (innerWidth <= 900) setSide(false) }
  const ask = (title: string, value: string, ok: (v: string) => void) => setDialog({ kind: 'name', title, value, ok })

  function addFolder(parentId: string | null) {
    ask(parentId ? 'Nouveau sous-dossier' : 'Nouveau dossier', '', (name) =>
      mutate((l) => ({ ...l, folders: [...l.folders, { id: uid(), name, parentId, updatedAt: Date.now() }] })))
  }
  function addNotebook(folderId: string | null, then?: () => void) {
    ask('Nouveau cahier', '', (name) => {
      const id = uid(), p = newPage(id, page!.paper)
      mutate((l) => ({ ...l, pages: [...l.pages, p], notebooks: [...l.notebooks, { id, name, folderId, favorite: false, pageIds: [p.id], updatedAt: Date.now() }] }))
      open(p.id)
      then?.()
    })
  }
  /** Suppression sans retour possible, réservée à la corbeille. */
  function purge(ids: string[]) {
    const names = full!.notebooks.filter((n) => ids.includes(n.id)).map((n) => `« ${n.name} »`).join(', ')
    setDialog({ kind: 'confirm', title: `Supprimer définitivement ${names} ? Ses pages seront perdues.`, ok: () =>
      mutate((l) => ({ ...l, notebooks: l.notebooks.filter((x) => !ids.includes(x.id)), pages: l.pages.filter((p) => !ids.includes(p.notebookId)) })) })
  }
  function deleteNotebook(n: Notebook) {
    if (lib!.notebooks.length === 1) return setNotice('Impossible de supprimer le dernier cahier.')
    setDialog({ kind: 'confirm', title: `Mettre « ${n.name} » et ses ${n.pageIds.length} page(s) à la corbeille ?`, ok: () => patchNotebook(n.id, { deletedAt: Date.now() }) })
  }
  function trashMany(ids: string[]) {
    if (lib!.notebooks.length <= ids.length) return setNotice('Gardez au moins un cahier.')
    setDialog({ kind: 'confirm', title: `Mettre ${ids.length} document(s) à la corbeille ?`, ok: () => ids.forEach((id) => patchNotebook(id, { deletedAt: Date.now() })) })
  }
  function deleteFolder(f: Folder) {
    setDialog({ kind: 'confirm', title: `Supprimer le dossier « ${f.name} » ? Son contenu sera déplacé au niveau supérieur.`, ok: () =>
      mutate((l) => ({
        ...l,
        folders: l.folders.filter((x) => x.id !== f.id).map((x) => (x.parentId === f.id ? { ...x, parentId: f.parentId, updatedAt: Date.now() } : x)),
        notebooks: l.notebooks.map((n) => (n.folderId === f.id ? { ...n, folderId: f.parentId, updatedAt: Date.now() } : n)),
      })) })
  }
  function insertPage(p: Page, at: number) {
    mutate((l) => ({
      ...l, pages: [...l.pages, p],
      notebooks: l.notebooks.map((n) => (n.id === p.notebookId ? { ...n, pageIds: [...n.pageIds.slice(0, at), p.id, ...n.pageIds.slice(at)], updatedAt: Date.now() } : n)),
    }))
    open(p.id)
  }
  function deletePage() {
    if (notebook!.pageIds.length === 1) return setNotice('Un cahier garde au moins une page.')
    setDialog({ kind: 'confirm', title: `Supprimer définitivement la page ${index + 1} ?`, ok: () => {
      const rest = notebook!.pageIds.filter((id) => id !== page!.id)
      mutate((l) => ({
        ...l, pages: l.pages.filter((p) => p.id !== page!.id),
        notebooks: l.notebooks.map((n) => (n.id === notebook!.id ? { ...n, pageIds: rest, updatedAt: Date.now() } : n)),
      }))
      open(rest[Math.min(index, rest.length - 1)])
    } })
  }
  function reorder(delta: number) {
    const ids = [...notebook!.pageIds], j = index + delta
    if (j < 0 || j >= ids.length) return
    ;[ids[index], ids[j]] = [ids[j], ids[index]]
    patchNotebook(notebook!.id, { pageIds: ids })
  }
  function movePage(target: string) {
    if (notebook!.pageIds.length === 1) return setNotice('Ajoutez d’abord une page : un cahier ne peut pas rester vide.')
    mutate((l) => ({
      ...l,
      pages: l.pages.map((p) => (p.id === page!.id ? { ...p, notebookId: target, updatedAt: Date.now() } : p)),
      notebooks: l.notebooks.map((n) =>
        n.id === notebook!.id ? { ...n, pageIds: n.pageIds.filter((id) => id !== page!.id), updatedAt: Date.now() }
        : n.id === target ? { ...n, pageIds: [...n.pageIds, page!.id], updatedAt: Date.now() } : n),
    }))
  }

  const json = (name: string, data: () => Promise<Blob>) => saveFile(`${name}.json`, data)

  const backupName = () => `civil-notes-${new Date().toISOString().slice(0, 10)}`
  const backupDone = () => { markBackup(); setBackedUp(Date.now()) }
  async function exportBackup() {
    try {
      const message = await json(backupName(), () => makeBackup(libRef.current))
      // Un export annulé ne compte pas comme une sauvegarde.
      if (/^(Fichier enregistré|Téléchargement lancé)/.test(message)) backupDone()
      setNotice(message)
    } catch { setNotice("La sauvegarde a échoué.") }
  }
  async function shareBackup() {
    try {
      await navigator.share({ files: [shareFile(backupName(), await makeBackup(libRef.current))], title: 'Sauvegarde Civil Notes' })
      backupDone(); setNotice('Sauvegarde envoyée.')
    } catch (e) {
      // Android exige que le partage suive immédiatement le toucher : on retombe sur le téléchargement.
      if ((e as Error).name !== 'AbortError') await exportBackup()
    }
  }
  async function importBackup(f: File) {
    try {
      const text = await f.text()
      const incoming = parseBackup(text)
      await restoreAssets(text) // les fichiers d'abord, pour que les pages les trouvent
      mutate((l) => mergeLibrary(l, incoming))
      history.current.clear()
      setNotice(`Sauvegarde importée : ${incoming.pages.length} page(s). Rien n'a été supprimé.`)
    } catch (e) {
      setNotice(e instanceof SyntaxError ? 'Fichier illisible.' : (e as Error).message)
    }
  }

  async function saveAs(rawName: string, format: string) {
    const name = rawName.replace(/[\\/:*?"<>|]+/g, '-').trim() || notebook!.name
    const pages = notebook!.pageIds.map((id) => libRef.current.pages.find((p) => p.id === id)!)
    // Une feuille de calcul n'a pas d'image : elle ne part pas dans un PDF ou un fichier Office.
    const drawn = pages.filter((p) => !p.sheet)
    const current = libRef.current.pages.find((p) => p.id === page!.id)!
    try {
      if (format === 'copy') {
        const id = uid()
        const copies = pages.map((p) => ({ ...p, id: uid(), notebookId: id, updatedAt: Date.now() }))
        mutate((l) => ({ ...l, pages: [...l.pages, ...copies], notebooks: [...l.notebooks, { ...notebook!, id, name, folderId: copyFolder === undefined ? notebook!.folderId : copyFolder, favorite: false, pageIds: copies.map((p) => p.id), updatedAt: Date.now() }] }))
        open(copies[index].id)
        setNotice(`Copie créée : « ${name} ». Vous travaillez maintenant dans la copie.`)
      } else if (format === 'png') {
        setNotice(await saveFile(`${name}.png`, async () => new Blob([await pngBytes(current)], { type: 'image/png' })))
      } else if (format === 'cn') {
        setNotice(await json(name, () => makeBackup({ folders: [], notebooks: [{ ...notebook!, name, folderId: null }], pages })))
      } else if (format === 'sheet-xlsx' || format === 'sheet-csv') {
        const sheet = current.sheet!, a = (await getAsset(sheet.source))!
        setNotice(await saveFile(`${name}.${format === 'sheet-xlsx' ? 'xlsx' : 'csv'}`, async () => {
          if (format === 'sheet-xlsx') return new Blob([(await writeXlsx(a.data, sheet.edits)) as BlobPart])
          const read = /\.(csv|tsv)$/i.test(sheet.name) ? [readCsv(new TextDecoder().decode(a.data))] : await readXlsx(a.data)
          return new Blob([toCsv(applyEdits(read, sheet.edits)[0])], { type: 'text/csv' })
        }))
      } else if (format === 'original') {
        const bg = current.bg!, a = (await getAsset(bg.source))!
        setNotice(await saveFile(`${name}.${bg.name.split('.').pop()}`, new Blob([a.data])))
      } else if (format === 'docx' || format === 'pptx' || format === 'xlsx') {
        setNotice(await saveFile(`${name}.${format}`, async () => {
          const images: PageImage[] = []
          for (const [i, p] of drawn.entries()) {
            setNotice(`Préparation de la page ${i + 1} sur ${drawn.length}…`)
            const texts = p.elements.flatMap((e) => ((e.type === 'text' || e.type === 'note' || e.type === 'comment') && e.text ? [e.text] : []))
            images.push({ jpeg: await jpegOf(await renderPage(p)), widthMm: p.paper.width, heightMm: p.paper.height, texts })
          }
          const made = await (format === 'docx' ? toDocx : format === 'pptx' ? toPptx : toXlsx)(images)
          return new Blob([made as BlobPart])
        }))
      } else {
        setNotice(await saveFile(`${name}.pdf`, async () => {
          setNotice('Préparation du PDF…')
          return new Blob([(await exportPdf(format === 'pdf-page' ? [current] : drawn)) as BlobPart], { type: 'application/pdf' })
        }))
      }
    } catch (e) {
      console.error(e)
      setNotice("L'enregistrement a échoué.")
    }
  }

  /** Sélectionne un objet pour le déplacer tout de suite ; l'outil en cours revient ensuite. */
  function takeInHand(id: string) {
    if (settings.tool !== 'lasso') resume.current = settings.tool
    setSettings((s) => ({ ...s, tool: 'lasso' }))
    setTimeout(() => canvas.current?.select([id]), 60)
    setNotice('Glissez l’image pour la déplacer. Pour la tourner : deux doigts, ou la poignée ronde.')
  }

  function liftBackground(): ImageElement | undefined {
    const current = libRef.current.pages.find((x) => x.id === page!.id)
    // « page » peut dater d'avant un changement de page par défilement : on relit la bibliothèque.
    const target = current && liftable(current) ? current : undefined
    if (!target) return
    const next = lift(target, uid())
    history.current.delete(target.id)
    patchPage(target.id, { bg: undefined, frame: undefined, elements: next.elements })
    return next.elements[0] as ImageElement
  }

  async function insertImage(f: File) {
    const target = page!.id
    try {
      const photo = await preparePhoto(f)
      const asset = await addAsset(f.name || 'photo.jpg', 'image/jpeg', photo.data)
      const p = libRef.current.pages.find((x) => x.id === target)!
      const W = p.paper.width * MM, H = p.paper.height * MM
      const k = Math.min((W * 0.5) / photo.w, (H * 0.4) / photo.h)
      const el: ImageElement = { id: uid(), type: 'image', color: '', size: 0, asset: asset.id, x: (W - photo.w * k) / 2, y: H * 0.08, w: photo.w * k, h: photo.h * k, rotate: 0, crop: { l: 0, t: 0, r: 0, b: 0 }, brightness: 1 }
      // L'image arrive au milieu de ce qu'on regarde.
      const middle = canvas.current?.center()[1]
      if (middle !== undefined) el.y = Math.max(0, Math.min(middle - el.h / 2, H - el.h))
      changeElements([...p.elements, el], target)
      takeInHand(el.id)
    } catch {
      setNotice("Cette image ne peut pas être lue.")
    }
  }


  /** Page suivante ou précédente par glissement ; une page est ajoutée après la dernière si elle n'est pas vide. */
  function flip(direction: 1 | -1) {
    const i = notebook!.pageIds.indexOf(page!.id), next = notebook!.pageIds[i + direction]
    if (next) return open(next)
    if (direction === 1 && !page!.sheet && (page!.elements.length || page!.pdf || page!.bg)) {
      insertPage(newPage(notebook!.id, page!.paper), i + 1)
      setNotice('Nouvelle page ajoutée.')
    }
  }

  async function chooseHomeWallpaper(f: File) {
    try {
      const photo = await preparePhoto(f)
      const asset = await addAsset(f.name || 'fond.jpg', 'image/jpeg', photo.data)
      setHomeWallpaper({ asset: asset.id, opacity: homeWallpaper?.opacity ?? 0.7 })
      setHome(true)
      setRibbon('options'); setBand(true) // pour régler l'intensité tout de suite
    } catch {
      setNotice('Cette image ne peut pas être lue.')
    }
  }

  /** Place le résultat d'un outil sous le contenu existant, ou sur une nouvelle page. */
  /**
   * Écrit un résultat ou une démonstration sous ce qui est déjà sur la feuille, sans recouvrir l'écriture.
   * Ce qui ne tient pas continue sur de nouvelles pages ; un schéma éventuel est ajouté à la suite.
   */
  async function insertText(text: string, drawing?: Blob) {
    const current = libRef.current.pages.find((x) => x.id === page!.id)!
    const W = current.paper.width * MM, H = current.paper.height * MM
    const size = text.split('\n').length > 8 ? 14 : 18, line = size * 1.3
    const chars = Math.max(20, Math.floor((W - 80) / (size * 0.56)))
    const wrap = new RegExp(`(.{1,${chars}})(\\s+|$)|(.{${chars}})`, 'g')
    const lines = text.replace(/\t/g, '   ').split('\n').flatMap((l) => (l.length <= chars ? [l] : l.match(wrap)!.map((p) => p.trimEnd())))
    const note = (chunk: string[], y: number): Element => ({ id: uid(), type: 'text', color: '#111827', size, x: 40, y, text: chunk.join('\n') })

    const used = current.elements.length ? bounds(current.elements) : null
    let y = used ? used.y + used.h + 20 : 40
    let fit = Math.max(0, Math.floor((H - y - 30) / line))
    if (fit < Math.min(3, lines.length)) fit = 0
    const here: Element[] = fit ? [note(lines.slice(0, fit), y)] : []
    y += Math.min(fit, lines.length) * line + 12
    let rest = lines.slice(fit)
    const paper = current.pdf || current.bg ? { ...DEFAULT_PAPER, template: 'blank' as const } : current.paper
    const added: Page[] = []
    const perPage = Math.max(1, Math.floor((current.paper.height * MM - 70) / line))
    while (rest.length) {
      const chunk = rest.slice(0, perPage)
      rest = rest.slice(perPage)
      added.push({ ...newPage(notebook!.id, paper), elements: [note(chunk, 40)] })
      y = 40 + chunk.length * line + 12
    }

    if (drawing) {
      const bitmap = await createImageBitmap(drawing)
      const k = Math.min(1, (W - 80) / bitmap.width, (H - 80) / bitmap.height)
      const w = bitmap.width * k, h = bitmap.height * k
      const asset = await addAsset('schema.png', 'image/png', await drawing.arrayBuffer())
      const image: Element = { id: uid(), type: 'image', color: '', size: 0, asset: asset.id, x: (W - w) / 2, y, w, h, rotate: 0, crop: { l: 0, t: 0, r: 0, b: 0 }, brightness: 1 }
      if (y + h > H - 20) added.push({ ...newPage(notebook!.id, paper), elements: [{ ...image, y: 40 }] })
      else if (added.length) added[added.length - 1].elements.push(image)
      else here.push(image)
    }

    if (here.length) changeElements([...current.elements, ...here], current.id)
    if (added.length) {
      const at = notebook!.pageIds.indexOf(current.id) + 1
      mutate((l) => ({
        ...l, pages: [...l.pages, ...added],
        notebooks: l.notebooks.map((n) => (n.id === current.notebookId ? { ...n, pageIds: [...n.pageIds.slice(0, at), ...added.map((p) => p.id), ...n.pageIds.slice(at)], updatedAt: Date.now() } : n)),
      }))
      if (!here.length) setPageId(added[0].id)
    }
    setNotice(!added.length ? 'Inséré sur la feuille.' : here.length ? `Inséré : la suite est sur ${added.length > 1 ? 'les pages suivantes' : 'la page suivante'}.` : 'Plus de place sur la feuille : inséré sur une nouvelle page.')
  }

  /** Ajoute les feuilles du formulaire après la page courante et affiche la première. */
  async function addFormulaSheet(images: Blob[]) {
    const paper = { ...DEFAULT_PAPER, template: 'blank' as const }
    const W = paper.width * MM, H = paper.height * MM
    const added: Page[] = []
    for (const [i, blob] of images.entries()) {
      const asset = await addAsset(`formulaire-${i + 1}.png`, 'image/png', await blob.arrayBuffer())
      const image: Element = { id: uid(), type: 'image', color: '', size: 0, asset: asset.id, x: 0, y: 0, w: W, h: H, rotate: 0, crop: { l: 0, t: 0, r: 0, b: 0 }, brightness: 1 }
      added.push({ ...newPage(notebook!.id, paper), title: i ? '' : 'Formulaire de géométrie', elements: [image] })
    }
    const at = notebook!.pageIds.indexOf(page!.id) + 1
    mutate((l) => ({
      ...l, pages: [...l.pages, ...added],
      notebooks: l.notebooks.map((n) => (n.id === notebook!.id ? { ...n, pageIds: [...n.pageIds.slice(0, at), ...added.map((p) => p.id), ...n.pageIds.slice(at)], updatedAt: Date.now() } : n)),
    }))
    setPageId(added[0].id)
    setNotice(`Formulaire ajouté : ${added.length} pages.`)
  }

  async function insertResult(r: Result, onNewPage: boolean) {
    let target = libRef.current.pages.find((x) => x.id === page!.id)!
    const blank = onNewPage || !!target.sheet
    if (blank) target = newPage(notebook!.id, { ...DEFAULT_PAPER, template: 'blank' })
    const W = target.paper.width * MM, H = target.paper.height * MM
    const added: Element[] = []
    let w = 0, h = 0
    if (r.image) {
      const blob = await new Promise<Blob>((ok) => r.image!.toBlob((b) => ok(b!), 'image/png'))
      const asset = await addAsset(`${r.name}.png`, 'image/png', await blob.arrayBuffer())
      const k = Math.min(r.maxScale ?? Infinity, (W * 0.85) / r.image.width, (H * 0.85) / r.image.height)
      w = r.image.width * k; h = r.image.height * k
    added.push({ id: uid(), type: 'image', color: '', size: 0, asset: asset.id, x: (W - w) / 2, y: 0, w, h, rotate: 0, crop: { l: 0, t: 0, r: 0, b: 0 }, brightness: 1 })
    }
    // Sous le dernier résultat texte ou image de la page, sans sortir de la feuille.
    const bottom = Math.max(40, ...target.elements.map((e) => (e.type === 'image' || e.type === 'note' ? e.y + e.h + 16 : e.type === 'text' ? e.y + e.text.split('\n').length * e.size * 1.3 + 8 : 40)))
    const y = Math.min(bottom, Math.max(40, H - h - 20))
    for (const e of added) if (e.type === 'image') e.y = y
    // La note de calcul d'une poutre va sur sa propre page, sous le schéma s'il y a la place.
    // Les longues lignes sont repliées : le texte d'une page ne revient pas seul à la ligne.
    const body = r.text?.split('\n').map((l) => l.replace(/(.{1,92})(\s+|$)/g, '$1\n    ').trimEnd()).join('\n')
    const size = 15, lines = body?.split('\n').length ?? 0, textHeight = lines * size * 1.3
    const fits = !r.image || y + h + 12 + textHeight <= H
    const note: Element | null = body ? { id: uid(), type: 'text', color: '#111827', size, x: 40, y: r.image ? (fits ? y + h + 12 : 40) : Math.min(bottom, H - textHeight - 20), text: body } : null
    if (note && fits) added.push(note)
    if (blank) {
      target = { ...target, elements: added }
      insertPage(target, index + 1)
    } else changeElements([...target.elements, ...added], target.id)
    if (note && !fits) {
      const next = { ...newPage(notebook!.id, target.paper), elements: [note] }
      insertPage(next, index + (blank ? 2 : 1))
      open(target.id)
    }
    setTool(null)
    setNotice(note && !fits ? 'Schéma inséré, note de calcul sur la page suivante.' : 'Résultat inséré. Déplacez-le avec l’outil Sélection.')
    const picture = added.find((e) => e.type === 'image')
    if (picture && !(note && !fits)) takeInHand(picture.id)
  }

  async function showCapture(area?: Area) {
    if (covering.current && area) return correct(area)
    try {
      const image = await capture(libRef.current.pages.find((p) => p.id === page!.id)!, area)
      if (image) setDialog({ kind: 'capture', image, url: image.toDataURL(), whole: !area })
    } catch { setNotice('La capture a échoué.') }
  }
  const captureBlob = (image: HTMLCanvasElement) => new Promise<Blob>((ok, fail) => image.toBlob((b) => (b ? ok(b) : fail(new Error('image'))), 'image/png'))
  async function saveCapture(image: HTMLCanvasElement) {
    setDialog(null)
    try { setNotice(await saveFile(`capture-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}.png`, () => captureBlob(image))) }
    catch { setNotice('La capture n’a pas pu être enregistrée.') }
  }
  async function copyCapture(image: HTMLCanvasElement) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': captureBlob(image) })])
      setDialog(null); setNotice('Capture copiée : collez-la dans une autre application.')
    } catch { setNotice('La copie est refusée ici. Utilisez « Enregistrer l’image ».') }
  }
  function insertCapture(image: HTMLCanvasElement, onNewPage: boolean) {
    setDialog(null)
    insertResult({ name: 'capture', image, maxScale: 0.5 }, onNewPage)
  }

  async function importPdfs(files: File[], folderId: string | null = null) {
    for (const f of files) {
      setNotice(`Importation de ${f.name}…`)
      try {
        const data = await f.arrayBuffer()
        const info = await readPdf(data)
        const asset = await addAsset(f.name, 'application/pdf', data)
        const id = uid()
        const pages: Page[] = info.map((x, i) => ({ ...newPage(id, { ...DEFAULT_PAPER, template: 'blank', width: x.width, height: x.height, margin: 0 }), pdf: { asset: asset.id, index: i, text: x.text } }))
        const name = f.name.replace(/\.pdf$/i, '')
        mutate((l) => ({ ...l, pages: [...l.pages, ...pages], notebooks: [...l.notebooks, { id, name, folderId, favorite: false, pageIds: pages.map((p) => p.id), updatedAt: Date.now() }] }))
        open(pages[0].id)
        setNotice(`${name} : ${pages.length} page(s) importée(s). L'original est conservé.`)
      } catch (e) {
        console.error(e)
        setNotice((e as Error).name === 'PasswordException' ? `${f.name} est protégé par un mot de passe.` : `Impossible d'importer ${f.name}.`)
      }
    }
  }

  /** Un seul cahier à partir de plusieurs : les pages sont copiées, rien n'est modifié. */
  async function assemble(name: string, parts: MergePart[]) {
    const id = uid(), pages: Page[] = []
    for (const part of parts) {
      for (const old of part.pages) pages.push({ ...old, id: uid(), notebookId: id, updatedAt: Date.now(), elements: old.elements.map((e) => ({ ...e, id: uid() })) })
    }
    mutate((l) => ({ ...l, pages: [...l.pages, ...pages], notebooks: [...l.notebooks, { id, name, folderId: null, favorite: false, pageIds: pages.map((p) => p.id), updatedAt: Date.now() }] }))
    setMerging(false)
    setHome(false)
    open(pages[0].id)
    setNotice(`« ${name} » : ${pages.length} pages assemblées. Les originaux sont intacts.`)
    // Proposer tout de suite d'en faire un fichier PDF.
    setDialog({ kind: 'saveas' })
  }

  function addNotebookWith(name: string, make: (notebookId: string) => Page[], folderId: string | null = null) {
    const id = uid(), pages = make(id)
    mutate((l) => ({ ...l, pages: [...l.pages, ...pages], notebooks: [...l.notebooks, { id, name, folderId, favorite: false, pageIds: pages.map((p) => p.id), updatedAt: Date.now() }] }))
    open(pages[0].id)
  }

  const askSheetMode = (name: string) => new Promise<'pdf' | 'table' | null>((resolve) =>
    setDialog({ kind: 'sheetmode', name, choose: (mode) => { setDialog(null); resolve(mode) } }))

  /** Pages d'un PDF ou d'une image, pour un cahier donné. */
  async function filePages(f: File, id: string): Promise<Page[]> {
    const data = await f.arrayBuffer()
    if (isImage(f)) {
      const bitmap = await createImageBitmap(f), width = 210, height = Math.round((210 * bitmap.height) / bitmap.width)
      bitmap.close()
      const asset = await addAsset(f.name, f.type, data)
      return [{ ...newPage(id, { ...DEFAULT_PAPER, template: 'blank', width, height, margin: 0 }), bg: { asset: asset.id, source: asset.id, name: f.name, width, height, text: '' } }]
    }
    const info = await readPdf(data), asset = await addAsset(f.name, 'application/pdf', data)
    return info.map((x, i) => ({ ...newPage(id, { ...DEFAULT_PAPER, template: 'blank', width: x.width, height: x.height, margin: 0 }), pdf: { asset: asset.id, index: i, text: x.text } }))
  }

  /** Nouvelle orientation : la feuille, la place du document et les annotations changent ensemble. */
  function reshape(next: Page) {
    setDialog(null)
    if (next === page) return
    // Les traits annulables appartiennent à l'ancienne feuille.
    history.current.delete(page!.id)
    patchPage(page!.id, { paper: next.paper, frame: next.frame, elements: next.elements })
  }

  /** Applique les corrections : une copie « (modifié) » est créée, l'original et son cahier restent intacts. */
  async function applyText(edits: Map<number, string>) {
    const bg = page!.bg!, kind = officeKind!
    setRetouch(false)
    setNotice('Mise à jour du fichier…')
    try {
      const made = await writePassages((await getAsset(bg.source))!.data, kind, edits)
      const data = made.buffer.slice(made.byteOffset, made.byteOffset + made.byteLength) as ArrayBuffer
      const rendered = await (kind === 'docx' ? renderDocx : renderPptx)(data, setNotice)
      const base = `${bg.name.replace(/\.\w+$/, '').replace(/ \(modifié\)$/, '')} (modifié)`
      const source = await addAsset(`${base}.${kind}`, 'application/octet-stream', data)
      // Les annotations suivent leur numéro de page.
      const before = notebook!.pageIds.map((pid) => libRef.current.pages.find((p) => p.id === pid)!).filter((p) => p.bg?.source === bg.source)
      const bgs: NonNullable<Page['bg']>[] = []
      for (const [i, r] of rendered.entries()) {
        const image = await addAsset(`${base}-${i + 1}.jpg`, 'image/jpeg', r.jpeg)
        bgs.push({ asset: image.id, source: source.id, name: `${base}.${kind}`, width: r.width, height: r.height, text: r.text, notes: r.notes })
      }
      addNotebookWith(base, (id) => bgs.map((next, i): Page => ({
        ...newPage(id, { ...DEFAULT_PAPER, template: 'blank', width: next.width, height: next.height, margin: 0 }), bg: next,
        elements: (before[i]?.elements ?? []).map((e) => ({ ...e, id: uid() })),
        ...(before[i]?.frame ? { paper: before[i].paper, frame: before[i].frame } : {}),
      })), notebook!.folderId)
      setNotice(`« ${base} » créé. L’original est intact.${rendered.length < before.length ? ' Le document a moins de pages : vérifiez vos annotations.' : ''}`)
    } catch (e) {
      console.error(e)
      setNotice('La modification a échoué ; le fichier n’a pas changé.')
    }
  }

  /** Retouche d'une image importée : un nouveau fond est calculé, le fichier d'origine est conservé. */
  function retouchImage() {
    setEditImage({ id: 'fond', type: 'image', color: '#000000', size: 1, x: 0, y: 0, w: page!.frame ? page!.bg!.width * MM : page!.paper.width * MM, h: page!.frame ? page!.bg!.height * MM : page!.paper.height * MM, asset: page!.bg!.asset, rotate: 0, crop: { l: 0, t: 0, r: 0, b: 0 }, brightness: 1 })
  }
  async function applyImage(img: ImageElement) {
    setEditImage(null)
    if (img.id !== 'fond') return changeElements(page!.elements.map((e) => (e.id === img.id ? img : e)))
    const bg = page!.bg!, src = imageFor(img.asset), id = page!.id, paper = page!.paper
    if (!src) return setNotice('L’image n’est pas encore chargée, réessayez.')
    const side = img.rotate % 180 !== 0, cv = document.createElement('canvas')
    cv.width = Math.max(1, Math.round((side ? src.height : src.width) * (1 - img.crop.l - img.crop.r)))
    cv.height = Math.max(1, Math.round((side ? src.width : src.height) * (1 - img.crop.t - img.crop.b)))
    const c = cv.getContext('2d')!
    c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height)
    drawImage(c, { ...img, w: cv.width, h: cv.height }, src)
    const asset = await addAsset(bg.name, 'image/jpeg', await jpegOf(cv))
    const width = img.w / MM, height = img.h / MM
    const f = page!.frame
    if (f) {
      // La feuille garde son orientation : l'image retouchée est ajustée à la place de l'ancienne.
      const [w, h] = f.turn % 180 ? [img.h, img.w] : [img.w, img.h], k = Math.min(f.w / w, f.h / h)
      patchPage(id, { bg: { ...bg, asset: asset.id, width, height }, frame: { turn: f.turn, x: f.x + (f.w - w * k) / 2, y: f.y + (f.h - h * k) / 2, w: w * k, h: h * k } })
    } else patchPage(id, { bg: { ...bg, asset: asset.id, width, height }, paper: { ...paper, width, height } })
    setNotice('Image retouchée. Le fichier d’origine est conservé.')
  }

  function correct(area: Area) {
    covering.current = false
    setSettings((s) => ({ ...s, tool: toolBefore.current }))
    setCorrection(area)
  }
  function placeCorrection(text: string) {
    const area = correction!, lines = text.trimEnd().split('\n')
    // La taille suit la hauteur encadrée, sans dépasser la largeur.
    const size = Math.max(8, Math.min(area.h / (lines.length * 1.3), area.w / (Math.max(1, ...lines.map((l) => l.length)) * 0.62)))
    changeElements([...page!.elements, { id: uid(), type: 'text', x: area.x, y: area.y, size, color: '#111827', text: text.trimEnd(), cover: [area.w, area.h] }])
    setCorrection(null)
    setNotice('Passage corrigé. Annuler (↶) le remet comme avant.')
  }

  /** Tout autre fichier : un texte devient des pages lisibles, le reste est gardé tel quel. Rien n'est refusé. */
  async function importAny(f: File, folderId: string | null, why = '') {
    if (f.size > 300e6) return setNotice(`${f.name} dépasse 300 Mo : trop gros pour l’application.`)
    setNotice(`Importation de ${f.name}…`)
    try {
      const data = await f.arrayBuffer()
      // Une copie de secours Civil Notes se restaure au lieu de s'afficher comme du texte.
      if (/\.json$/i.test(f.name) && /"pages"\s*:/.test(decodeText(data.slice(0, 2_000_000))) && /"notebooks"\s*:/.test(decodeText(data.slice(0, 2_000_000)))) return importBackup(f)
      const asset = await addAsset(f.name, f.type || 'application/octet-stream', data)
      const file = { asset: asset.id, name: f.name, size: f.size }
      const texts = isText(f) ? textPages(decodeText(data)) : null
      const shown = texts ?? [`${f.name}\n${fileSize(f.size)}`]
      addNotebookWith(f.name.replace(/\.\w+$/, '') || f.name, (id) => shown.map((text, i): Page => ({
        ...newPage(id, { ...DEFAULT_PAPER, template: 'blank' }), title: i ? '' : f.name, ...(i ? {} : { file }),
        elements: text ? [{ id: uid(), type: 'text', x: 56, y: 56, size: texts ? 13 : 20, color: '#111827', text }] : [],
      })), folderId)
      setNotice(why || (texts ? `${f.name} importé : ${shown.length} page(s). L’original est conservé.` : `${f.name} rangé. L’application ne l’affiche pas : ouvrez-le avec une autre application.`))
    } catch (e) {
      console.error(e)
      setNotice(`Impossible d’importer ${f.name} : la place disponible est peut-être insuffisante.`)
    }
  }

  /** Plusieurs PDF ou images en un seul cahier ; les autres fichiers sont importés à part. */
  async function importCombined(files: File[], folderId: string | null, name: string) {
    const together = files.filter((f) => isImage(f) || /\.pdf$/i.test(f.name)), apart = files.filter((f) => !together.includes(f))
    if (apart.length) await importOffice(apart, folderId)
    setNotice('Combinaison des fichiers…')
    const id = uid(), pages: Page[] = [], failed: string[] = []
    for (const f of together) {
      try { pages.push(...(await filePages(f, id))) } catch (e) { console.error(e); failed.push(f.name) }
    }
    if (!pages.length) return setNotice('Aucun fichier n’a pu être combiné.')
    mutate((l) => ({ ...l, pages: [...l.pages, ...pages], notebooks: [...l.notebooks, { id, name, folderId, favorite: false, pageIds: pages.map((p) => p.id), updatedAt: Date.now() }] }))
    open(pages[0].id)
    setNotice(`« ${name} » : ${pages.length} pages.${failed.length ? ` Non ajouté : ${failed.join(', ')}.` : ' Les originaux sont intacts.'}`)
  }

  async function importOffice(files: File[], folderId: string | null = null) {
    for (const f of files) {
      const ext = f.name.split('.').pop()!.toLowerCase(), name = f.name.replace(/\.\w+$/, '')
      if (ext === 'pdf') { await importPdfs([f], folderId); continue }
      if (isImage(f)) {
        try {
          const id = uid(), pages = await filePages(f, id)
          mutate((l) => ({ ...l, pages: [...l.pages, ...pages], notebooks: [...l.notebooks, { id, name, folderId, favorite: false, pageIds: pages.map((p) => p.id), updatedAt: Date.now() }] }))
          open(pages[0].id)
          setNotice(`${f.name} importé.`)
        } catch { await importAny(f, folderId, `${f.name} : image que la tablette n’affiche pas, rangée telle quelle.`) }
        continue
      }
      if (['doc', 'xls', 'ppt'].includes(ext)) { await importAny(f, folderId, `Ancien format .${ext} : rangé tel quel. Pour l’afficher ici, enregistrez-le en .${ext}x dans Office.`); continue }
      if (!['docx', 'pptx', 'xlsx', 'csv'].includes(ext)) { await importAny(f, folderId); continue }
      const isSheet = ext === 'xlsx' || ext === 'csv'
      const mode = isSheet ? await askSheetMode(f.name) : null
      if (isSheet && !mode) continue
      setNotice(`Importation de ${f.name}…`)
      try {
        const data = await f.arrayBuffer()
        const sheets = !isSheet ? [] : ext === 'csv' ? [readCsv(decodeText(data))] : await readXlsx(data)
        const rendered = isSheet ? (mode === 'pdf' ? await sheetPages(sheets, setNotice) : null) : await (ext === 'docx' ? renderDocx : renderPptx)(data, setNotice)
        const source = await addAsset(f.name, 'application/octet-stream', data)
        if (!rendered) {
          const text = sheets.flatMap((s) => [...s.cells.values()].map((c) => c.v)).join(' ').slice(0, 200_000)
          addNotebookWith(name, (id) => [{ ...newPage(id), title: f.name, sheet: { source: source.id, name: f.name, text, edits: {}, comments: {} } }], folderId)
        } else {
          const bgs: NonNullable<Page['bg']>[] = []
          for (const [i, r] of rendered.entries()) {
            const image = await addAsset(`${name}-${i + 1}.jpg`, 'image/jpeg', r.jpeg)
            bgs.push({ asset: image.id, source: source.id, name: f.name, width: r.width, height: r.height, text: r.text, notes: r.notes })
          }
          // PowerPoint : un espace ligné sous chaque diapositive pour prendre des notes.
          addNotebookWith(name, (id) => bgs.map((bg) => ({ ...newPage(id, { ...DEFAULT_PAPER, template: ext === 'pptx' ? 'lined' : 'blank', width: bg.width, height: ext === 'pptx' ? bg.height * 1.6 : bg.height, margin: ext === 'pptx' ? 10 : 0 }), bg })), folderId)
        }
        setNotice(`${f.name} importé. L'original est conservé intact.`)
      } catch (e) {
        console.error(e)
        setNotice(`Importation impossible : ${(e as Error).message}`)
      }
    }
  }

  async function exportOriginal(source: string, name: string) {
    const a = await getAsset(source)
    if (a) setNotice(await saveFile(name, new Blob([a.data])))
  }

  const folderPath = (f: Folder): string => {
    const parent = lib.folders.find((x) => x.id === f.parentId)
    return parent ? `${folderPath(parent)} / ${f.name}` : f.name
  }

  const notebookRow = (n: Notebook) => (
    <div key={n.id} className={'row' + (n.id === notebook.id ? ' active' : '')}>
      <button className="name" onClick={() => open(n.pageIds[0])}>📓 {n.name} <small>{n.pageIds.length}</small></button>
      <button aria-label={`Favori ${n.name}`} aria-pressed={n.favorite} onClick={() => patchNotebook(n.id, { favorite: !n.favorite })}>{n.favorite ? '★' : '☆'}</button>
    </div>
  )
  const tree = (parentId: string | null) => (
    <>
      {lib.folders.filter((f) => f.parentId === parentId).map((f) => (
        <details key={f.id} open={!f.id.startsWith('prog-')}>
          <summary>📁 {f.name}</summary>
          <div className="folder-actions">
            <button onClick={() => addNotebook(f.id)}>+ cahier</button>
            <button onClick={() => addFolder(f.id)}>+ dossier</button>
            <button onClick={() => ask('Renommer le dossier', f.name, (name) => patchFolder(f.id, { name }))}>Renommer</button>
            <button onClick={() => deleteFolder(f)}>Supprimer</button>
          </div>
          <div className="nested">{tree(f.id)}</div>
        </details>
      ))}
      {lib.notebooks.filter((n) => n.folderId === parentId).map(notebookRow)}
    </>
  )

  const results = search(lib, query)
  const favPages = lib.pages.filter((p) => p.favorite)
  const favBooks = lib.notebooks.filter((n) => n.favorite)
  const set = (patch: Partial<Settings>) => { setSettings((s) => ({ ...s, ...patch })); if (patch.tool && patch.tool !== 'lasso') canvas.current?.deselect() }

  return (
    <div className={'app' + (reading ? ' reading' : '') + (warm ? ' warm' : '')}>
      <header>
        <button aria-label="Menu" title="Cahiers" aria-expanded={!home && side && tab === 'books'} onClick={() => { if (home) { setHome(false); setTab('books'); setSide(true) } else togglePanel('books') }}><Icon name="menu" /></button>
        <button aria-label="Mes notes" title="Mes notes" onClick={() => { setSci(false); setBand(false); setHome(true) }}><Icon name="books" /></button>
        <strong className="brand"><Icon name="poutre" size={26} />Civil Notes AI</strong>
        <input className="title" aria-label="Titre de la page" placeholder={`${notebook.name} · page ${index + 1}`} value={page.title} onChange={(e) => patchPage(page.id, { title: e.target.value })} />
        <span className={'status ' + status} role="status">{status === 'ok' ? '✓ Enregistré' : status === 'saving' ? 'Enregistrement…' : '⚠ Non enregistré'}</span>
        <button aria-label="Enregistrer un fichier" title="Enregistrer sous (Ctrl+S)" onClick={() => setDialog({ kind: 'saveas' })}><Icon name="save" /></button>
        <button aria-label="Chercher un mot-clé" title="Rechercher (Ctrl+F)" aria-pressed={searching} onClick={() => { setSearching(home || !searching); setHome(false) }}><Icon name="search" /></button>
        <button aria-label="Marque-page" title="Marque-page" aria-pressed={!!page.bookmark} onClick={() => setDialog({ kind: 'bookmarks' })}><Icon name="mark" /></button>
        <button aria-label="Favori page" aria-pressed={page.favorite} onClick={() => patchPage(page.id, { favorite: !page.favorite })}>{page.favorite ? '★' : '☆'}</button>
        {document.fullscreenEnabled && (
          <button aria-label={fullscreen ? 'Quitter le plein écran' : 'Agrandir en plein écran'} title={fullscreen ? 'Quitter le plein écran' : 'Plein écran'} aria-pressed={fullscreen}
            onClick={() => (fullscreen ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => setNotice('Le plein écran est refusé ici.'))}><Icon name={fullscreen ? 'unfull' : 'full'} /></button>
        )}
      </header>

      <input ref={wallpaperInput} data-testid="wallpaper-input" type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) chooseHomeWallpaper(f); e.target.value = '' }} />
      <input ref={photoInput} data-testid="photo-input" type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) insertImage(f); e.target.value = '' }} />
      <input ref={imageInput} data-testid="image-input" type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) insertImage(f); e.target.value = '' }} />
      <input ref={officeInput} data-testid="office-input" type="file" multiple hidden onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) setIncoming(f) }} />
      <input ref={file} type="file" accept=".json,.txt,application/json,text/plain" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) importBackup(f); e.target.value = '' }} />

      {remind && !home && status !== 'error' && needsBackup(lib, backedUp) && (
        <div className="reminder">
          <span>Dernière copie de secours : {backupAge(backedUp)}. Vos notes ne sont que sur cette tablette.</span>
          <button className="primary" onClick={exportBackup}>Créer la copie</button>
          <button onClick={() => setRemind(false)}>Plus tard</button>
        </div>
      )}
      {status === 'error' && <div className="banner">Le stockage de l’appareil est indisponible : vos notes seront perdues à la fermeture. Exportez une sauvegarde.</div>}

      <div className="ribbon-tabs">
        <button className="file-tab" aria-pressed={side && tab === 'file'} onClick={() => togglePanel('file')}>Fichier</button>
        {([['home', 'Accueil'], ['insert', 'Insertion'], ['tools', 'Outils'], ['view', 'Affichage'], ['options', 'Options']] as const).map(([id, label]) => (
          <button key={id} aria-pressed={ribbon === id && (!home || band)} onClick={() => { setBand(!(home && band && ribbon === id)); setRibbon(id) }}>{label}</button>
        ))}
        {(recorder.state || (!home && !page.sheet)) && (
          <span className="undo-redo">
            {recorder.state && <button className="rec" aria-label="Arrêter l’enregistrement" onClick={recorder.stop}>⏹ {clock(recorder.elapsed)}</button>}
            <button aria-label="Annuler" title="Annuler" onClick={() => step('undo')}><Icon name="undo" /></button>
            <button aria-label="Rétablir" title="Rétablir" onClick={() => step('redo')}><Icon name="redo" /></button>
          </span>
        )}
      </div>
      <nav className="ribbon" aria-label="Ruban" hidden={home && !band} onClick={(e) => { const b = (e.target as HTMLElement).closest('button'); if (b && !b.closest('[data-stay]')) setHome(false) }}>
        {ribbon === 'home' && (page.sheet ? <p>Feuille de calcul : modifiez les cellules dans le tableau ci-dessous.</p> : (
          <>
            {group('Stylets', toolButtons('ball', 'fountain', 'pencil', 'highlighter', 'eraser'))}
            {group('Trait', ([['fin', 1.5, 5], ['moyen', 3, 9], ['épais', 6, 14]] as const).map(([name, size, dot]) => (
              <button key={name} className="width" aria-label={`Trait ${name}`} title={`Trait ${name}`} aria-pressed={settings.size === size} onClick={() => set({ size })}><i style={{ width: dot, height: dot }} /></button>
            )))}
            {group('Sélection', toolButtons('lasso', 'hand'))}
            {group('Couleur', <>
              {COLORS.map((c) => (
                <button key={c} className="swatch" style={{ background: c }} aria-label={`Couleur ${c}`} aria-pressed={settings.color === c} onClick={() => { set({ color: c }); if (selected) canvas.current?.recolor(c) }} />
              ))}
              <input type="color" aria-label="Autre couleur" value={settings.color} onChange={(e) => set({ color: e.target.value })} />
            </>)}
          </>
        ))}
        {ribbon === 'insert' && (
          <>
            {group('Pages', command('page', 'Page vierge', () => insertPage(newPage(notebook.id, page.paper), index + 1)))}
            {group('Fichiers', <>
              {command('imp', 'Importer', () => pickFiles())}
              {!page.sheet && command('camera', 'Photo', () => photoInput.current!.click())}
              {!page.sheet && command('image', 'Image', () => imageInput.current!.click())}
            </>)}
            {!page.sheet && <>
              {group('Annotations', toolButtons('text', 'comment'))}
              {group('Post-it', <>
                {NOTE_COLORS.map(([color, name]) => <button key={color} className="note-swatch" aria-label={`Post-it ${name}`} title={`Post-it ${name}`} style={{ background: color }} onClick={() => { set({ tool: 'lasso' }); canvas.current?.addNote(color) }} />)}
                {selected > 0 && page.elements.some((e) => e.type === 'note' && canvas.current?.selected().includes(e.id)) && <button onClick={() => setDialog({ kind: 'note', id: page.elements.find((e) => e.type === 'note' && canvas.current!.selected().includes(e.id))!.id })}>Écrire au clavier</button>}
              </>)}
              {group('Cours', <>
                {command(recorder.state ? 'stop' : 'mic', recorder.state ? 'Arrêter' : 'Enregistrer l’audio', () => (recorder.state ? recorder.stop() : recorder.start(page.id)))}
                {!!page.audio?.length && command('sound', 'Écouter', () => setDialog({ kind: 'audio' }))}
              </>)}
              {group('Repères', command('mark', 'Marque-page', () => setDialog({ kind: 'bookmarks' })))}
              {group('Formes', toolButtons('line', 'rect', 'ellipse'))}
              {group('Capture', toolButtons('capture'))}
            </>}
          </>
        )}
        {ribbon === 'tools' && (
          <>
            {!page.sheet && group('Instruments', <>
              <button title="Règle" aria-label="Règle" aria-pressed={settings.ruler} onClick={() => set({ ruler: !settings.ruler })}><Icon name="regle" />Règle</button>
              <button title="Équerre" aria-label="Équerre" aria-pressed={!!settings.square} onClick={() => set({ square: !settings.square })}><Icon name="square" />Équerre</button>
              <button title="Compas" aria-label="Compas" aria-pressed={!!settings.compass} onClick={() => set({ compass: !settings.compass })}><Icon name="compass" />Compas</button>
              <button title="Rapporteur" aria-label="Rapporteur" aria-pressed={!!settings.protractor} onClick={() => set({ protractor: !settings.protractor })}><Icon name="protractor" />Rapporteur</button>
            </>)}
            {group('Calcul', <>
              <span data-stay className="contents">{command('calc', 'Calculatrice scientifique', () => { setHome(false); setDiag(false); setSciRequest(null); setSci(true) })}</span>
              <span data-stay className="contents">{command('book', 'Formulaire', () => { setHome(false); setDiag(false); setSciRequest({ section: 'formulas', at: Date.now() }); setSci(true) })}</span>
              {command('ruler', 'Conversion', () => setTool('units'))}
              {command('stats', 'Statistiques', () => setTool('stats'))}
              {command('graph', 'Graphique', () => setTool('graph'))}
            </>)}
            {group('Structures', <>
              {command('beam', 'Poutre', () => setTool('beam'))}
              {command('continu', 'Hyperstatique', () => setTool('continuous'))}
              {command('truss', 'Treillis', () => setTool('truss'))}
              {command('section', 'Sections', () => setTool('section'))}
            </>)}
          </>
        )}
        {ribbon === 'view' && (
          <>
            {page.sheet ? <p>Feuille de calcul : pas de zoom.</p> : <>
              {group('Zoom', <>
                <button aria-label="Zoom arrière" title="Zoom arrière" onClick={() => canvas.current?.zoom(1 / 1.25)}>−</button>
                <button aria-label="Ajuster à l'écran" title="Ajuster à l'écran" onClick={() => canvas.current?.fit()}>⤢</button>
                <button aria-label="Zoom avant" title="Zoom avant" onClick={() => canvas.current?.zoom(1.25)}>+</button>
                <button onClick={() => canvas.current?.fit('width')}>Largeur</button>
                <button onClick={() => canvas.current?.fit('page')}>Page entière</button>
              </>)}
              {group('Lecture', <>
                <button onClick={() => setDialog({ kind: 'goto' })}>Aller à la page…</button>
                <button onClick={() => read(true)}>Mode lecture</button>
                <button aria-pressed={warm} onClick={() => setWarm(!warm)}>Lumière douce</button>
              </>)}
              {group('Disposition', <>
                <button aria-pressed={spread} onClick={() => {
                  setSpread(!spread)
                  if (!spread && !isDocument) setNotice('Deux pages côte à côte : pour les documents importés de plusieurs pages.')
                }}>Deux pages</button>
                <button aria-pressed={pagesOpen && !side} onClick={() => { const show = !(pagesOpen && !side); if (show) setSide(false); setPagesOpen(show) }}>Pages à gauche</button>
              </>)}
              {group('Repères', <>
                <button aria-pressed={settings.marks !== false} onClick={() => set({ marks: settings.marks === false })}>Bords gradués (cm)</button>
              </>)}
            </>}
                      </>
        )}
        {ribbon === 'options' && (
          <>
            <div data-stay className="contents">{group('Fond de « Mes notes »', <>
              {command('photo', homeWallpaper ? 'Changer l’image' : 'Image de fond', () => wallpaperInput.current!.click())}
              {homeWallpaper && <>
                <div className="wallpaper-settings">
                  <label>Intensité
                    <input type="range" aria-label="Intensité de l’image de fond" min={10} max={100} step={5} value={Math.round(homeWallpaper.opacity * 100)} onChange={(e) => { setHomeWallpaper({ ...homeWallpaper, opacity: Number(e.target.value) / 100 }); setHome(true) }} />
                  </label>
                </div>
                <button onClick={() => setHomeWallpaper(null)}>Retirer le fond</button>
              </>}
            </>)}</div>
            {group('Page', command('paper', 'Modèle de page', () => (page.pdf || page.bg || page.sheet ? setDialog({ kind: 'orient' }) : setDialog({ kind: 'paper' }))))}
            <div data-stay className="contents">{group('Thème', <>
              {command(dark ? 'sun' : 'moon', dark ? 'Mode clair' : 'Mode sombre', () => setDark(!dark))}
              {THEMES.map(([id, name, back, accent]) => <button key={id} className="theme-swatch" aria-label={`Thème ${name}`} title={name} aria-pressed={dark && palette === id} style={{ background: `linear-gradient(135deg, ${back} 55%, ${accent} 55%)` }} onClick={() => { setPalette(id); setDark(true) }} />)}
              {dark && <button aria-pressed={darkPaper} title="Affiche la feuille en sombre ; l’impression et les PDF restent clairs" onClick={() => setDarkPaper(!darkPaper)}>Feuille sombre</button>}
            </>)}</div>
            {group('Préférences', <>
              <button title="Maintenir le stylet immobile en fin de trait pour obtenir une forme nette" aria-pressed={settings.autoShape} onClick={() => set({ autoShape: !settings.autoShape })}>Formes auto</button>
              <button title="Désactivé : le doigt déplace la page, seul le stylet écrit" aria-pressed={settings.finger} onClick={() => set({ finger: !settings.finger })}>Dessin au doigt</button>
            </>)}
            <div data-stay className="contents">{group('Démarrage', <button aria-pressed={homeAtStart} onClick={() => setHomeAtStart(!homeAtStart)}>Ouvrir sur « Mes notes »</button>)}</div>
            {group('Aide', command('pulse', 'Diagnostic S Pen', () => setDiag(!diag)))}
          </>
        )}
      </nav>

      {sizing && (
        <>
          <div className="sizing-back" onPointerDown={() => setSizing(null)} />
          <div className="sizing" role="dialog" aria-label="Réglage de la taille" style={{ left: sizing.left, top: sizing.top }}>
            <b>{sizing.tool === 'eraser' ? 'Gomme (diamètre)' : 'Épaisseur du trait'}</b>
            {sizing.tool === 'eraser'
              ? <>
                {slider('Diamètre de la gomme', settings.eraser, 6, 100, 2, (eraser) => set({ eraser }), Math.min(30, settings.eraser * 0.5))}
                <div className="eraser-mode">
                  <button aria-pressed={!settings.wholeStroke} onClick={() => set({ wholeStroke: false })}>Partie touchée</button>
                  <button aria-pressed={!!settings.wholeStroke} onClick={() => set({ wholeStroke: true })}>Trait entier</button>
                </div>
              </>
              : slider('Épaisseur du trait', settings.size, 0.5, 16, 0.5, (size) => set({ size }), Math.min(26, settings.size * 1.6), settings.color)}
          </div>
        </>
      )}

      <div className="body" style={{ ...(sideWidth.width ? { ['--aside' as string]: `${sideWidth.width}px` } : {}), ...(pagesWidth.width ? { ['--pages' as string]: `${pagesWidth.width}px` } : {}) }}>
        {home && (
          <Home library={lib} onDelete={deleteNotebook} trash={{ ...full!, notebooks: full!.notebooks.filter((n) => n.deletedAt) }}
            onRestore={(n) => patchNotebook(n.id, { deletedAt: undefined })} onPurge={purge}
            onSettings={() => { setRibbon('options'); setBand(true) }}
            onNewFolder={addFolder} onDeleteFolder={deleteFolder}
            onRenameFolder={(f) => ask('Renommer le dossier', f.name, (name) => patchFolder(f.id, { name }))}
            onRename={(n) => ask('Renommer le cahier', n.name, (name) => patchNotebook(n.id, { name }))}
            onFolder={(n, folderId) => patchNotebook(n.id, { folderId })}
            onFile={(ids, folderId) => { ids.forEach((id) => patchNotebook(id, { folderId })); setNotice(`${ids.length} document(s) déplacé(s).`) }}
            onTrash={trashMany}
            onCombine={(ids) => { setMergeStart(ids); setMerging(true) }}
            onReorder={(ids) => mutate((l) => ({ ...l, notebooks: l.notebooks.map((n) => (ids.includes(n.id) ? { ...n, order: ids.indexOf(n.id) } : n)) }))}
            wallpaper={homeWallpaper} beside={side && tab === 'file'} onClose={() => setHome(false)}
            onOpen={(id) => { open(id); setHome(false) }}
            onNew={(folderId) => addNotebook(folderId, () => setHome(false))}
            onImport={(folderId) => pickFiles(folderId)}
            onFavorite={(n) => patchNotebook(n.id, { favorite: !n.favorite })}
            backup={backupAge(backedUp)} onBackup={exportBackup} />
        )}
        {!reading && side && !(home && tab === 'books') && (
          <aside>
            {tab === 'file' ? (
              <div className="menu" role="menu" onClick={(e) => { if (innerWidth <= 900 && (e.target as HTMLElement).closest('[role=menuitem]')) setSide(false) }}>
                <h2>Créer et ouvrir</h2>
                <button role="menuitem" onClick={() => addNotebook(null)}>📓 Nouveau cahier</button>
                <button role="menuitem" onClick={() => pickFiles()}>📥 Importer un fichier…<small>Tous les fichiers — PDF et images à combiner si vous en choisissez plusieurs</small></button>
                <button role="menuitem" onClick={() => { setMergeStart([]); setMerging(true) }}>📚 Combiner des cahiers…<small>Réunir des documents déjà dans l’application</small></button>
                <h2>Enregistrer</h2>
                <p className="saved-info">✓ <b>Vos notes s’enregistrent toutes seules</b> dans l’application, sur cette tablette. Vous n’avez rien à faire.</p>
                <button role="menuitem" onClick={() => setDialog({ kind: 'saveas' })}>📄 Enregistrer sous…<small>Créer un PDF, une image ou une copie</small></button>
                {(page.pdf || page.bg || page.sheet || page.file) && <h2>Ce document</h2>}
                {page.pdf && <button role="menuitem" onClick={() => setDialog({ kind: 'pdftext', text: page.pdf!.text })}>Texte de cette page PDF…</button>}
                {page.bg && <button role="menuitem" onClick={() => setDialog({ kind: 'pdftext', text: page.bg!.text })}>Texte de cette page…</button>}
                {page.bg?.notes && <button role="menuitem" onClick={() => setDialog({ kind: 'pdftext', title: 'Notes du présentateur', text: page.bg!.notes! })}>Notes du présentateur…</button>}
                {(page.bg || page.sheet) && <button role="menuitem" onClick={() => exportOriginal((page.bg ?? page.sheet)!.source, (page.bg ?? page.sheet)!.name)}>Récupérer le fichier d’origine</button>}
                <h2>Copie de secours</h2>
                <p>Un fichier contenant tous vos cahiers, à garder hors de la tablette en cas de panne. Dernière copie : <b data-testid="backup-age">{backupAge(backedUp)}</b>.</p>
                <button role="menuitem" onClick={exportBackup}>🛟 Créer une copie de secours<small>Tous les cahiers, en un seul fichier</small></button>
                {canShare() && <button role="menuitem" onClick={shareBackup}>Envoyer vers Drive ou par courriel…</button>}
                <button role="menuitem" onClick={() => file.current!.click()}>♻️ Restaurer une copie de secours…</button>
              </div>
            ) : (
              <>
            <input type="search" placeholder="Rechercher (titres et texte tapé)" aria-label="Rechercher" value={query} onChange={(e) => setQuery(e.target.value)} />
            {query ? (
              <section>
                {results.length ? results.map((r) => (
                  <button key={r.page.id} className="result" onClick={() => open(r.page.id)}>
                    <b>{r.notebook.name}</b> · p. {r.notebook.pageIds.indexOf(r.page.id) + 1}<small>{r.excerpt}</small>
                  </button>
                )) : <p>Aucun résultat.</p>}
              </section>
            ) : (
              <>
                {(favBooks.length > 0 || favPages.length > 0) && (
                  <section>
                    <h2>Favoris</h2>
                    {favBooks.map((n) => <button key={n.id} className="result" onClick={() => open(n.pageIds[0])}>📓 {n.name}</button>)}
                    {favPages.map((p) => <button key={p.id} className="result" onClick={() => open(p.id)}>★ {p.title || lib.notebooks.find((n) => n.id === p.notebookId)?.name + ' · page'}</button>)}
                  </section>
                )}
                <section>
                  <h2>Cahiers</h2>
                  <div className="folder-actions">
                    <button onClick={() => addNotebook(null)}>+ Cahier</button>
                    <button onClick={() => addFolder(null)}>+ Dossier</button>
                  </div>
                  {tree(null)}
                </section>
                <section>
                  <h2>Cahier ouvert</h2>
                  <button onClick={() => ask('Renommer le cahier', notebook.name, (name) => patchNotebook(notebook.id, { name }))}>Renommer</button>
                  <button onClick={() => deleteNotebook(notebook)}>Supprimer</button>
                  <label>Dossier
                    <select aria-label="Dossier du cahier" value={notebook.folderId ?? ''} onChange={(e) => patchNotebook(notebook.id, { folderId: e.target.value || null })}>
                      <option value="">(aucun)</option>
                      {lib.folders.map((f) => <option key={f.id} value={f.id}>{folderPath(f)}</option>)}
                    </select>
                  </label>
                </section>
              </>
            )}
              </>
            )}
          </aside>
        )}
        {!reading && pagesOpen && !side && !home && (
          <PagesPanel pages={notebook.pageIds.flatMap((id) => lib.pages.find((p) => p.id === id) ?? [])} current={page.id} onOpen={open} onClose={() => setPagesOpen(false)} />
        )}
        {!home && (
          <Grip label="le volet" min={side || (!pagesOpen && lastPanel.current === 'side') ? 200 : 110}
            panel={{ ...(side || (!pagesOpen && lastPanel.current === 'side') ? sideWidth : pagesWidth), open: side || pagesOpen, setOpen: showPanel, choose: showPanel }} />
        )}

        <main>
          {page.sheet ? (
            <SheetView key={page.id} sheet={page.sheet} onChange={(sheet) => patchPage(page.id, { sheet })} onNotice={setNotice} />
          ) : (
          <Canvas ref={canvas} page={page} index={notebook.pageIds.indexOf(page.id)} stack={stack} onScrollTo={setPageId} settings={reading ? { ...settings, spread, reading: true, marks: false, ruler: false, square: false, protractor: false, compass: false } : { ...settings, spread }} onChange={changeElements} onSelection={setSelected}
            onComment={(at, old) => setDialog({ kind: 'comment', at, old })}
            onNote={(id) => setDialog({ kind: 'note', id })}
            onCapture={showCapture}
            onFlip={flip}
            onTraced={setTraced}
            onPick={takeInHand}
            onLift={liftBackground}
            onDoubleTap={() => {
              const erasing = settings.tool === 'eraser'
              if (!erasing) lastPen.current = settings.tool
              set({ tool: erasing ? lastPen.current : 'eraser' })
              setNotice(erasing ? 'Stylo' : 'Gomme')
            }}
            onPen={() => { setSettings((s) => ({ ...s, finger: false })); setNotice('S Pen détecté : le doigt déplace maintenant la page.') }} />
          )}
          {sci && !home && (
            <SciModule onClose={() => { setSci(false); setSciRequest(null) }} request={sciRequest} onSheet={addFormulaSheet} onTool={setTool} onCalculator={() => { setSci(false); setCalc(true) }}
              onInsert={page.sheet ? undefined : insertText} />
          )}
          {calc && <Calculator onClose={() => setCalc(false)} onInsert={page.sheet ? undefined : insertText} />}
          {tool && <ToolDialog kind={tool} onInsert={insertResult} onClose={() => setTool(null)} />}
          {searching && (
            <SearchWindow library={lib} notebookId={notebook.id} currentPage={page.id} query={keyword} setQuery={setKeyword}
              onOpen={(id) => open(id)} onClose={() => setSearching(false)} />
          )}
          {diag && <Diagnostic onClose={() => setDiag(false)} />}
          {!home && !selected && (page.pdf || page.bg) && (
            <div className="edit-doc">
              {officeKind && <button onClick={() => setRetouch(true)}>✎ Modifier le texte</button>}
              {imagePage && <button onClick={retouchImage}>✎ Retoucher l’image</button>}
              {!officeKind && <button aria-pressed={settings.tool === 'capture' && covering.current} onClick={() => {
                covering.current = true
                if (settings.tool !== 'capture') toolBefore.current = settings.tool
                setSettings((s) => ({ ...s, tool: 'capture' }))
                setNotice('Encadrez le passage à corriger avec le stylet ou le doigt.')
              }}>✎ Corriger un passage</button>}
            </div>
          )}
          {page.file && !home && <FileCard key={page.id} file={page.file} onNotice={setNotice} />}
          {!selected && traced && page.elements.some((e) => e.id === traced) && (
            <div className="float">
              <button onClick={() => {
                const id = traced
                if (settings.tool !== 'lasso') resume.current = settings.tool
                setTraced(null); setSettings((s) => ({ ...s, tool: 'lasso' }))
                setTimeout(() => canvas.current?.select([id]), 0)
              }}>✥ Déplacer le tracé</button>
              <button aria-label="Masquer la proposition" onClick={() => setTraced(null)}>✕</button>
            </div>
          )}
          {selected > 0 && (
            <div className="float">
              <span>{selected} objet(s)</span>
              {(() => {
                const one = selected === 1 && page.elements.find((e) => e.id === canvas.current?.selected()[0])
                return one && one.type === 'image' ? <button onClick={() => setEditImage(one)}>Retoucher</button> : null
              })()}
              <button onClick={() => { setClip(canvas.current!.copy()); setNotice('Copié. Ouvrez la page voulue puis touchez Coller.') }}>Copier</button>
              <button onClick={() => canvas.current?.duplicate()}>Dupliquer</button>
              <button onClick={() => canvas.current?.remove()}>Supprimer</button>
              <button onClick={() => canvas.current?.deselect()}>Fermer</button>
            </div>
          )}
          {notice && <div className="toast" onClick={() => setNotice('')}>{notice} ✕</div>}
        </main>
      </div>

      {reading && (
        <div className="reading-bar">
          <button aria-label="Page précédente" disabled={notebook.pageIds.indexOf(page.id) === 0} onClick={() => open(notebook.pageIds[notebook.pageIds.indexOf(page.id) - 1])}>‹</button>
          <button title="Aller à la page" onClick={() => setDialog({ kind: 'goto' })}>{notebook.pageIds.indexOf(page.id) + 1} / {notebook.pageIds.length}</button>
          <button aria-label="Page suivante" disabled={notebook.pageIds.indexOf(page.id) === notebook.pageIds.length - 1} onClick={() => open(notebook.pageIds[notebook.pageIds.indexOf(page.id) + 1])}>›</button>
          <button className="primary" onClick={() => read(false)}>Quitter la lecture</button>
        </div>
      )}
      <footer hidden={home}>
        <span className="cell"><u>Dossier</u>{lib.folders.find((f) => f.id === notebook.folderId)?.name ?? '—'}</span>
        <span className="cell"><u>Cahier</u>{notebook.name}</span>
        <button aria-label="Page précédente" disabled={index === 0} onClick={() => open(notebook.pageIds[index - 1])}>‹</button>
        <button aria-label="Voir toutes les pages" title="Toutes les pages" aria-pressed={pagesOpen && !side} onClick={() => { setPagesOpen(!(pagesOpen && !side)); setSide(false) }}>▤</button>
        <span data-testid="pageno">Page {index + 1} / {notebook.pageIds.length}</span>
        <button aria-label="Page suivante" disabled={index === notebook.pageIds.length - 1} onClick={() => open(notebook.pageIds[index + 1])}>›</button>
        <span className="sep" />
        <button onClick={() => insertPage(newPage(notebook.id, page.paper), index + 1)}>+ Page</button>
        <button onClick={() => insertPage({ ...page, id: uid(), favorite: false, updatedAt: Date.now(), elements: page.elements.map((e) => ({ ...e, id: uid() })), bookmark: undefined, audio: undefined }, index + 1)}>Dupliquer</button>
        {clip.length > 0 && !page.sheet && <button onClick={() => { set({ tool: 'lasso' }); canvas.current?.paste(clip) }}>📋 Coller</button>}
        {!!page.audio?.length && <button aria-label="Écouter les enregistrements" onClick={() => setDialog({ kind: 'audio' })}>🔊 {page.audio.length}</button>}
        <button aria-label="Avancer la page" onClick={() => reorder(-1)}>⇤</button>
        <button aria-label="Reculer la page" onClick={() => reorder(1)}>⇥</button>
        {lib.notebooks.length > 1 && (
          <select aria-label="Déplacer la page vers" value="" onChange={(e) => movePage(e.target.value)}>
            <option value="" disabled>Déplacer vers…</option>
            {lib.notebooks.filter((n) => n.id !== notebook.id).map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
          </select>
        )}
        {!page.sheet && !page.file && <button onClick={() => setDialog({ kind: 'orient' })}>Orientation…</button>}
        <button onClick={deletePage}>Supprimer la page</button>
      </footer>

      {editImage && (
        <ImageEditor image={editImage} onCancel={() => setEditImage(null)} onApply={applyImage} />
      )}
      {retouch && officeKind && (
        <TextEditor source={page.bg!.source} name={page.bg!.name} kind={officeKind} onCancel={() => setRetouch(false)} onApply={applyText} />
      )}
      {correction && (
        <form className="overlay" onSubmit={(e) => { e.preventDefault(); placeCorrection(String(new FormData(e.currentTarget).get('text'))) }}>
          <div className="dialog" role="dialog" aria-modal="true" aria-label="Corriger un passage">
            <h2>Corriger un passage</h2>
            <label>Nouveau texte<textarea name="text" aria-label="Nouveau texte" autoFocus rows={3} /></label>
            <p className="save-note">Le passage encadré est caché par un fond blanc. Laissez vide pour seulement l’effacer. Dans un PDF exporté, l’ancien texte reste présent dessous : n’utilisez pas ceci pour cacher une information secrète.</p>
            <div className="actions">
              <button type="button" onClick={() => setCorrection(null)}>Annuler</button>
              <button type="submit" className="primary">Remplacer</button>
            </div>
          </div>
        </form>
      )}

      {incoming && (
        <ImportWindow files={incoming} folders={lib.folders} folder={importFolder.current} onCancel={() => setIncoming(null)}
          onImport={(files, folderId, combine) => { setIncoming(null); setHome(false); if (combine) importCombined(files, folderId, combine); else importOffice(files, folderId) }} />
      )}
      {merging && (
        <MergeDialog start={mergeStart} onCancel={() => setMerging(false)} onAssemble={assemble}
          notebooks={lib.notebooks.filter((n) => !lib.pages.some((p) => p.notebookId === n.id && p.sheet)).map((n) => ({ id: n.id, name: n.name, pages: n.pageIds.flatMap((id) => lib.pages.find((p) => p.id === id) ?? []) }))} />
      )}
      {dialog && (
        <div className="overlay" onClick={(e) => e.target === e.currentTarget && (dialog.kind === 'sheetmode' ? dialog.choose(null) : setDialog(null))}>
          <form className="dialog" role="dialog" aria-modal="true" onSubmit={(e) => {
            e.preventDefault()
            if (dialog.kind === 'name') { const v = String(new FormData(e.currentTarget).get('name')).trim(); if (!v) return; dialog.ok(v) }
            if (dialog.kind === 'confirm') dialog.ok()
            if (dialog.kind === 'goto') {
              const n = Number(new FormData(e.currentTarget).get('number'))
              if (n >= 1) open(notebook.pageIds[Math.min(notebook.pageIds.length, Math.round(n)) - 1])
              setDialog(null)
              return
            }
            if (dialog.kind === 'saveas') { const d = new FormData(e.currentTarget); saveAs(String(d.get('name')), String(d.get('format'))) }
            if (dialog.kind === 'note') {
              const text = String(new FormData(e.currentTarget).get('note')).trim()
              changeElements(page.elements.map((x) => (x.id === dialog.id && x.type === 'note' ? { ...x, text } : x)))
            }
            if (dialog.kind === 'bookmarks') {
              const data = new FormData(e.currentTarget), color = String(data.get('color') ?? BOOKMARK_COLORS[0][0])
              patchPage(page.id, { bookmark: { color, label: String(data.get('label')).trim() } })
            }
            if (dialog.kind === 'comment') {
              const text = String(new FormData(e.currentTarget).get('comment')).trim()
              const old = dialog.old
              const rest = page.elements.filter((x) => x.id !== old?.id)
              if (!text) { if (old) changeElements(rest) }
              else changeElements([...rest, { id: old?.id ?? uid(), type: 'comment', color: '', size: 26, x: old?.type === 'comment' ? old.x : dialog.at[0], y: old?.type === 'comment' ? old.y : dialog.at[1], text }])
            }
            setDialog(null)
          }}>
            {dialog.kind === 'capture' ? (
              <>
                <h2>Capture</h2>
                <img className="preview" alt="Capture" src={dialog.url} />
                <button type="button" className="primary" onClick={() => saveCapture(dialog.image)}>Enregistrer l’image</button>
                {typeof ClipboardItem !== 'undefined' && <button type="button" onClick={() => copyCapture(dialog.image)}>Copier</button>}
                <button type="button" onClick={() => insertCapture(dialog.image, false)}>Coller dans cette page</button>
                <button type="button" onClick={() => insertCapture(dialog.image, true)}>Coller sur une nouvelle page</button>
                {!dialog.whole && <button type="button" onClick={() => showCapture()}>Capturer toute la page</button>}
              </>
            ) : dialog.kind === 'sheetmode' ? (
              <>
                <h2>{dialog.name}</h2>
                <button type="button" className="choice" onClick={() => dialog.choose('pdf')}><b>Convertir en PDF</b><small>Des pages à annoter. Les cellules ne sont plus modifiables.</small></button>
                <button type="button" className="choice" onClick={() => dialog.choose('table')}><b>Garder le tableau modifiable</b><small>Cellules, formules et export XLSX.</small></button>
              </>
            ) : dialog.kind === 'audio' ? (
              <>
                <h2>Enregistrements de cette page</h2>
                {(page.audio ?? []).map((r) => <RecordingItem key={r.id} recording={r} onRemove={() => patchPage(page.id, { audio: page.audio!.filter((x) => x.id !== r.id) })} />)}
                {!page.audio?.length && <p>Aucun enregistrement.</p>}
              </>
            ) : dialog.kind === 'note' ? (
              <>
                <h2>Texte du post-it</h2>
                <textarea name="note" aria-label="Texte du post-it" rows={5} autoFocus defaultValue={page.elements.map((x) => (x.id === dialog.id && x.type === 'note' ? x.text : '')).join('')} />
              </>
            ) : dialog.kind === 'bookmarks' ? (
              <>
                <h2>Marque-page</h2>
                <input name="label" aria-label="Nom du marque-page" placeholder="Nom (facultatif)" defaultValue={page.bookmark?.label ?? ''} />
                <div className="bookmark-colors" role="radiogroup" aria-label="Couleur du marque-page">
                  {BOOKMARK_COLORS.map(([color, name]) => <input key={color} type="radio" name="color" value={color} aria-label={name} style={{ background: color }} defaultChecked={(page.bookmark?.color ?? BOOKMARK_COLORS[0][0]) === color} />)}
                </div>
                {page.bookmark && <button type="button" onClick={() => { patchPage(page.id, { bookmark: undefined }); setDialog(null) }}>Retirer de cette page</button>}
                {lib.pages.some((p) => p.bookmark) && <h3>Mes marque-pages</h3>}
                {lib.notebooks.flatMap((n) => n.pageIds.map((pid, i) => {
                  const marked = lib.pages.find((p) => p.id === pid)
                  return marked?.bookmark && (
                    <button type="button" key={pid} className="result bookmark-item" style={{ borderLeftColor: marked.bookmark.color }} onClick={() => { setDialog(null); open(pid) }}>
                      {marked.bookmark.label || marked.title || 'Sans nom'}<small>{n.name} · page {i + 1}</small>
                    </button>
                  )
                }))}
              </>
            ) : dialog.kind === 'comment' ? (
              <>
                <h2>Commentaire</h2>
                <textarea name="comment" aria-label="Commentaire" rows={5} autoFocus defaultValue={dialog.old?.type === 'comment' ? dialog.old.text : ''} />
                <p>Vider le texte supprime le commentaire.</p>
              </>
            ) : dialog.kind === 'pdftext' ? (
              <>
                <h2>{dialog.title ?? 'Texte de la page'}</h2>
                <textarea aria-label="Texte extrait" rows={14} readOnly value={dialog.text || 'Aucun texte : ce PDF est probablement une numérisation.'} />
                <button type="button" onClick={() => navigator.clipboard.writeText(dialog.text).then(() => setNotice('Texte copié.'), () => setNotice('Sélectionnez le texte pour le copier.'))}>Copier</button>
              </>
            ) : dialog.kind === 'saveas' ? (
              <SaveAs name={notebook.name} original={officeKind} sheet={!page.sheet ? 'none' : /\.(csv|tsv)$/i.test(page.sheet.name) ? 'csv' : 'xlsx'}
                folders={lib.folders} folder={copyFolder === undefined ? notebook.folderId : copyFolder} onFolder={setCopyFolder} onClose={() => setDialog(null)} />
            ) : dialog.kind === 'goto' ? (
              <>
                <h2>Aller à la page</h2>
                <label>Numéro de page, de 1 à {notebook.pageIds.length}
                  <input name="number" type="number" inputMode="numeric" min={1} max={notebook.pageIds.length} defaultValue={notebook.pageIds.indexOf(page.id) + 1} autoFocus onFocus={(e) => e.target.select()} />
                </label>
              </>
            ) : dialog.kind === 'orient' ? (
              <>
                <h2>Orientation de cette page</h2>
                <div className="row">
                  {(['portrait', 'paysage'] as const).map((o) => <button key={o} aria-pressed={orientationOf(page) === o} onClick={() => reshape((page.pdf || page.bg ? orientDocument : setOrientation)(page, o))}>{o === 'portrait' ? 'Portrait' : 'Paysage'}</button>)}
                </div>
                <div className="row">
                  <button onClick={() => reshape(turnPage(turnPage(turnPage(page))))}>⟲ Tourner à gauche</button>
                  <button onClick={() => reshape(turnPage(page))}>⟳ Tourner à droite</button>
                </div>
                <p>{page.pdf || page.bg ? 'La page du document tourne, avec vos traits.' : 'Portrait et paysage changent la feuille sans tourner l’écriture ; les flèches tournent tout.'}</p>
              </>
            ) : dialog.kind === 'paper' ? (
              <PaperForm paper={page.paper} onChange={(paper) => patchPage(page.id, { paper })} />
            ) : (
              <>
                <h2>{dialog.title}</h2>
                {dialog.kind === 'name' && <input name="name" aria-label="Nom" autoFocus defaultValue={dialog.value} />}
              </>
            )}
            <div className="actions">
              {dialog.kind !== 'paper' && dialog.kind !== 'pdftext' && dialog.kind !== 'audio' && <button type="button" onClick={() => (dialog.kind === 'sheetmode' ? dialog.choose(null) : setDialog(null))}>Annuler</button>}
              <button className="primary" type="submit" hidden={dialog.kind === 'sheetmode' || dialog.kind === 'capture'}>{dialog.kind === 'confirm' ? 'Supprimer' : dialog.kind === 'saveas' ? 'Enregistrer' : dialog.kind === 'bookmarks' ? 'Marquer cette page' : 'OK'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}

function PaperForm({ paper, onChange }: { paper: Paper; onChange(p: Paper): void }) {
  const set = (patch: Partial<Paper>) => onChange({ ...paper, ...patch })
  const [w, h] = [paper.width, paper.height]
  const format = Object.entries(FORMATS).find(([, [a, b]]) => (a === w && b === h) || (a === h && b === w))?.[0] ?? ''
  const num = (label: string, key: 'width' | 'height' | 'margin', min: number, max: number) => (
    <label>{label} (mm)
      <input type="number" key={paper[key]} defaultValue={paper[key]} min={min} max={max}
        onBlur={(e) => set({ [key]: Math.max(min, Math.min(max, +e.target.value || DEFAULT_PAPER[key])) })} />
    </label>
  )
  return (
    <>
      <h2>Modèle de page</h2>
      <label>Modèle
        <select aria-label="Modèle" value={paper.template} onChange={(e) => set({ template: e.target.value as Template })}>
          {Object.entries(TEMPLATES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <label>Format
        <select value={format} onChange={(e) => { const f = FORMATS[e.target.value]; if (f) set({ width: w > h ? f[1] : f[0], height: w > h ? f[0] : f[1] }) }}>
          <option value="">Personnalisé</option>
          {Object.keys(FORMATS).map((k) => <option key={k}>{k}</option>)}
        </select>
      </label>
      <button type="button" onClick={() => set({ width: h, height: w })}>Portrait ↔ paysage</button>
      {num('Largeur', 'width', 80, 600)}
      {num('Hauteur', 'height', 80, 600)}
      {num('Marge', 'margin', 0, 40)}
      <label>Couleur du papier<input type="color" value={paper.color} onChange={(e) => set({ color: e.target.value })} /></label>
      <label>Couleur des lignes<input type="color" value={paper.lineColor} onChange={(e) => set({ lineColor: e.target.value })} /></label>
    </>
  )
}
