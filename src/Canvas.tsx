import { flipDirection } from './flip'
import { flushSync } from 'react-dom'
import { GAP, clampView, inside, pageAt, stackLayout, visible } from './stack'
import { useLayoutEffect, forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { MM, uid, type ImageElement, type Element, type Page, type PenTool, type Pt } from './model'
import { inPolygon, outline, bounds, dist, hits, lassoSelect, recognize, transform, cutStroke, type Ruler, type XY } from './geometry'
import { changedArea, elementBox, overlaps, type Box } from './paint'
import { arcPoints, drawCompass, grabCompass, openCompass, turned, type CompassPart, type CompassPose } from './compass'
import { clear, drawInstrument, grab, settle, protractor, ruler, snapper, square, turn, SQUARE, type Instrument, type Kind } from './instruments'
import { frameOf, liftable, spinImage } from './orient'
import { drawBackground, drawElement, drawElements, drawPaper } from './render'
import { wantPdf, imageFor, onAssetReady, pdfBackground } from './assets'

export type Tool = PenTool | 'eraser' | 'lasso' | 'line' | 'rect' | 'ellipse' | 'text' | 'comment' | 'hand' | 'capture'
export interface Area { x: number; y: number; w: number; h: number }
export interface Settings { tool: Tool; color: string; size: number; eraser: number /* diamètre à l'écran */; finger: boolean; spread?: boolean /* deux pages côte à côte */; reading?: boolean /* tout contact fait seulement défiler */; autoShape: boolean; ruler: boolean; square?: boolean; protractor?: boolean; wholeStroke?: boolean; compass?: boolean; marks?: boolean /* bords gradués, affichés sauf refus */ }
export interface CanvasHandle { zoom(k: number): void; fit(mode?: 'width' | 'page'): void; deselect(): void; remove(): void; duplicate(): void; recolor(c: string): void; select(ids: string[]): void; selected(): string[]; center(): XY; addNote(color: string): void; copy(): Element[]; paste(els: Element[]): void }
interface Props { /** Rang de la page dans son cahier. */ index: number; /** Toutes les pages du cahier. */ stack: Page[]; /** Le défilement continu a amené une autre page au milieu de l'écran. */ onScrollTo(id: string): void; page: Page; settings: Settings; onChange(els: Element[]): void; onSelection(n: number): void; onPen(): void; onComment(at: XY, old?: Element): void; onNote(id: string): void; onDoubleTap(): void; /** Un trait ou un arc vient d'être tracé avec un instrument. */ onTraced?(id: string): void; onCapture(area: Area): void; onFlip(direction: 1 | -1): void; /** Une image a été touchée : on la prend en main. */ onPick(id: string): void; /** Décolle l'image de fond de la page pour la prendre en main. */ onLift(): ImageElement | undefined }

type Action =
  | { k: 'draw'; el: Element; hold?: number; rest?: XY; snapped?: { stroke: Extract<Element, { type: 'stroke' }>; at: XY }; edge?: (q: XY) => XY }
  | { k: 'erase'; els: Element[]; at?: XY }
  | { k: 'lasso'; poly: XY[] }
  | { k: 'capture'; from: XY; to: XY }
  | { k: 'move' | 'scale'; from: XY; base: Element[]; box: { x: number; y: number; w: number; h: number } }
  | { k: 'pan'; last: XY; from: XY }
  | { k: 'turn'; image: ImageElement; from: number; base: Element[] }
  | { k: 'ruler'; tool: Instrument; last: XY; rotate: boolean; want: Instrument['pose'] }
  | { k: 'compass'; part: CompassPart; last: XY; from: number; sweep: number; el?: Extract<Element, { type: 'stroke' }> }

export const Canvas = forwardRef<CanvasHandle, Props>(function Canvas(props, ref) {
  const wrap = useRef<HTMLDivElement>(null)
  const base = useRef<HTMLCanvasElement>(null)
  const top = useRef<HTMLCanvasElement>(null)
  const P = useRef(props); P.current = props
  const view = useRef({ s: 1, x: 0, y: 0 })
  const action = useRef<{ id: number; a: Action; loose?: boolean } | null>(null)
  const touches = useRef(new Map<number, XY>())
  const penAt = useRef(0)
  const penDown = useRef(false) // vrai entre le « pointerdown » et le « pointerup » du stylet
  const hover = useRef(0) // dernier survol du stylet avec le bouton enfoncé
  const sel = useRef<string[]>([])
  const tap = useRef<{ at: XY; t: number } | null>(null)
  const lastTap = useRef<{ at: XY; t: number } | null>(null)
  const preview = useRef<Element[]>([])
  const twoFingers = useRef<{ from: XY; to: XY; zoom: number } | null>(null)
  /** Appui long en attente sur une image. */
  const press = useRef<{ id: number; at: XY; timer: number } | null>(null)
  /** Rotation à deux doigts d'une image prise en main. */
  const twist = useRef<{ image: ImageElement; base: Element[]; from: number } | null>(null)
  const poses = useRef<Record<Kind, Ruler>>({ ruler: { x: 300, y: 300, angle: 0 }, square: { x: 200, y: 520, angle: 0 }, protractor: { x: 400, y: 600, angle: 0 } })
  /** Instruments posés sur la feuille, le dernier étant au-dessus. */
  const instruments = (): Instrument[] => {
    const st = P.current.settings, p = poses.current
    return [...(st.ruler ? [ruler(p.ruler)] : []), ...(st.square ? [square(p.square)] : []), ...(st.protractor ? [protractor(p.protractor)] : [])]
  }
  const compass = useRef<CompassPose>({ x: 400, y: 300, r: 40 * MM, angle: 0 })
  /** Instruments déjà en place, dans l'ordre d'arrivée : un nouveau venu ne les déplace pas. */
  const placed = useRef<Kind[]>([])
  function makeRoom() {
    const shown = instruments()
    const order = [...placed.current.flatMap((k) => shown.find((t) => t.kind === k) ?? []), ...shown.filter((t) => !placed.current.includes(t.kind))]
    let moved = false
    order.forEach((tool, i) => { if (clear(tool, order.slice(0, i))) moved = true })
    placed.current = order.map((t) => t.kind)
    return moved
  }
  const [editing, setEditing] = useState<{ id: string | null; x: number; y: number; text: string; left: number; top: number; size: number; color: string } | null>(null)
  const editingRef = useRef(editing); editingRef.current = editing

  const setSel = (ids: string[]) => { sel.current = ids; P.current.onSelection(ids.length) }

  function ctx(cv: HTMLCanvasElement) {
    const c = cv.getContext('2d')!, d = window.devicePixelRatio || 1, v = view.current
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.clearRect(0, 0, cv.width, cv.height)
    c.setTransform(d * v.s, 0, 0, d * v.s, d * v.x, d * v.y)
    return c
  }

  const across = useRef<HTMLCanvasElement>(null), upright = useRef<HTMLCanvasElement>(null)
  const marked = useRef('')

  /** Bords gradués en centimètres, qui suivent le zoom et le déplacement de la feuille. */
  function drawMarks() {
    const h = across.current, side = upright.current
    if (!h || !side || !h.clientWidth) return
    const d = window.devicePixelRatio || 1, v = view.current, cm = 10 * MM * v.s, paper = P.current.page.paper
    const color = getComputedStyle(h).color
    const key = [v.s, v.x, v.y, d, h.clientWidth, side.clientHeight, paper.width, paper.height, color].join()
    if (key === marked.current) return
    marked.current = key
    for (const [cv, flat, from, length] of [[h, true, v.x, paper.width / 10], [side, false, v.y, paper.height / 10]] as const) {
      const w = cv.clientWidth, t = cv.clientHeight
      cv.width = w * d; cv.height = t * d
      const c = cv.getContext('2d')!
      c.scale(d, d); c.strokeStyle = c.fillStyle = color; c.lineWidth = 0.8; c.font = '600 10px "Barlow Semi Condensed", sans-serif'; c.textBaseline = 'top'
      c.beginPath()
      // Millimètres visibles seulement quand ils se distinguent.
      const step = cm >= 40 ? 1 : cm >= 14 ? 5 : 10
      for (let mm = 0; mm <= length * 10; mm += step) {
        const at = from + (mm / 10) * cm, size = mm % 10 === 0 ? 9 : mm % 5 === 0 ? 6 : 3
        if (at < 0 || at > (flat ? w : t)) continue
        if (flat) { c.moveTo(at, t); c.lineTo(at, t - size) } else { c.moveTo(w, at); c.lineTo(w - size, at) }
        if (mm % 10 === 0 && (cm >= 18 || mm % 50 === 0)) c.fillText(String(mm / 10), flat ? at + 2 : 2, flat ? 2 : at + 2)
      }
      c.stroke()
    }
  }

  // Un document importé se lit en continu ; un cahier manuscrit se tourne page par page.
  const continuous = () => P.current.stack.length > 1 && !P.current.page.sheet && P.current.stack.some((p) => p.pdf || p.bg)
  const anchor = () => Math.max(0, P.current.stack.findIndex((p) => p.id === P.current.page.id))
  const sheets = () => stackLayout(P.current.stack, anchor(), P.current.settings.spread ? 2 : 1)
  const samples = useRef<[number, number, number][]>([])
  const glide = useRef(0)
  /** Page que le défilement vient d'amener : la vue est gardée telle quelle à l'écran. */
  const carried = useRef<{ id: string; top: number; left: number } | null>(null)
  const kept = useRef<string | null>(null)

  const confine = () => { if (continuous()) view.current = clampView(view.current, sheets(), anchor(), wrap.current!.clientWidth, wrap.current!.clientHeight) }

  /** La page « i » devient la page courante, sans que rien ne bouge à l'écran. */
  function switchTo(i: number) {
    const to = P.current.stack[i]
    if (!to || to.id === P.current.page.id) return
    const at = sheets()[i]
    carried.current = { id: to.id, top: at.top, left: at.left }
    flushSync(() => P.current.onScrollTo(to.id))
  }
  function comeToRest() {
    glide.current = 0
    if (continuous()) switchTo(pageAt(sheets(), (wrap.current!.clientHeight / 2 - view.current.y) / view.current.s, (wrap.current!.clientWidth / 2 - view.current.x) / view.current.s))
    painted.current = null
    drawBase()
  }
  function halt() {
    if (!glide.current) return
    cancelAnimationFrame(glide.current)
    comeToRest()
  }
  /** Comme dans une liste : la feuille continue sur son élan puis ralentit. */
  function fling() {
    const list = samples.current, last = list[list.length - 1], first = list.find((p) => last && last[0] - p[0] < 100)
    samples.current = []
    if (!continuous()) return
    let vx = 0, vy = 0
    if (first && last && last[0] > first[0] && performance.now() - last[0] < 80) { vx = (last[1] - first[1]) / (last[0] - first[0]); vy = (last[2] - first[2]) / (last[0] - first[0]) }
    if (Math.hypot(vx, vy) < 0.15) return comeToRest()
    let then = performance.now()
    const step = (now: number) => {
      const dt = Math.min(40, Math.max(0, now - then)), before = view.current.y
      then = now
      view.current.x += vx * dt; view.current.y += vy * dt
      confine()
      const fade = Math.pow(0.9972, dt)
      vx *= fade; vy *= fade
      if (Math.hypot(vx, vy) < 0.03 || (dt > 0 && view.current.y === before && Math.abs(vy) > Math.abs(vx))) return comeToRest()
      drawBase()
      glide.current = requestAnimationFrame(step)
    }
    glide.current = requestAnimationFrame(step)
  }
  const follow = (at: XY) => { samples.current.push([performance.now(), at[0], at[1]]); if (samples.current.length > 12) samples.current.shift() }

  /** Demande les pages PDF utiles : celles à l'écran, puis les voisines. */
  function request(first: number, last: number) {
    const list = P.current.stack, here = anchor(), moving = !!glide.current || action.current?.a.k === 'pan' || touches.current.size > 1
    const order = [here, ...Array.from({ length: last - first + 1 }, (_, i) => first + i).filter((i) => i !== here)]
    const refs = (at: number[]) => at.flatMap((i) => (list[i]?.pdf ? [list[i].pdf!] : []))
    const now = refs(order)
    // Une page manuscrite n'est pas encore dans la liste au tout premier dessin.
    if (!list.length && P.current.page.pdf) return wantPdf([P.current.page.pdf], 1, !moving)
    wantPdf([...now, ...refs([last + 1, first - 1, last + 2])], now.length, !moving)
  }

  /** Une autre page du document, visible au-dessus ou au-dessous de la page courante. */
  function drawOther(c: CanvasRenderingContext2D, page: Page) {
    drawPaper(c, page.paper)
    const bg = page.bg ? imageFor(page.bg.asset) : null
    if (bg) drawBackground(c, page, bg, page.bg!.width * MM, page.bg!.height * MM)
    const pdf = page.pdf ? pdfBackground(page.pdf.asset, page.pdf.index) : null
    if (pdf) drawBackground(c, page, pdf, page.paper.width * MM, page.paper.height * MM)
    drawElements(c, page.elements)
  }

  /** Ce qui est actuellement peint sur la feuille, pour ne refaire que ce qui a changé. */
  const painted = useRef<{ key: unknown[]; els: Element[] } | null>(null)

  function drawBase() {
    if (!base.current) return
    drawMarks()
    if (action.current?.a.k !== 'ruler' && makeRoom()) painted.current = null
    const cv = base.current, c = cv.getContext('2d')!, d = window.devicePixelRatio || 1, v = view.current
    const { page } = P.current, a = action.current?.a
    const bg = page.bg ? imageFor(page.bg.asset) : null
    const pdf = page.pdf ? pdfBackground(page.pdf.asset, page.pdf.index) : null
    let els = a?.k === 'erase' ? a.els : a?.k === 'move' || a?.k === 'scale' || a?.k === 'turn' || twist.current ? preview.current : page.elements
    const hidden = editingRef.current?.id
    // Tout ce qui, en changeant, oblige à repeindre la feuille entière.
    const around: [Page, { top: number; left: number }][] = []
    const here = anchor()
    let range: [number, number] = [here, here]
    if (continuous()) {
      const all = sheets(), h = wrap.current!.clientHeight
      range = visible(all, -v.y / v.s, (h - v.y) / v.s)
      for (let i = range[0]; i <= range[1]; i++) if (i !== here) around.push([P.current.stack[i], all[i]])
    }
    request(range[0], range[1])
    const key = [page.id, page.paper, page.frame, page.bookmark, bg, pdf, hidden, v.s, v.x, v.y, d, cv.width, cv.height,
      ...around.flatMap(([p]) => [p, p.pdf ? pdfBackground(p.pdf.asset, p.pdf.index) : p.bg ? imageFor(p.bg.asset) : null])]
    const last = painted.current
    const area = !last || key.some((k, i) => k !== last.key[i]) ? 'all' : changedArea(last.els, els)
    painted.current = { key, els }
    if (area === 'none') return drawTop()

    c.save()
    c.setTransform(1, 0, 0, 1, 0, 0)
    let box: Box | null = null
    if (area !== 'all') {
      // Zone à refaire, en pixels entiers de l'écran pour ne pas laisser de liseré.
      const k = d * v.s
      const x0 = Math.max(0, Math.floor(area[0] * k + d * v.x) - 2), y0 = Math.max(0, Math.floor(area[1] * k + d * v.y) - 2)
      const x1 = Math.min(cv.width, Math.ceil(area[2] * k + d * v.x) + 2), y1 = Math.min(cv.height, Math.ceil(area[3] * k + d * v.y) + 2)
      if (x1 <= x0 || y1 <= y0) { c.restore(); return drawTop() }
      box = [(x0 - d * v.x) / k, (y0 - d * v.y) / k, (x1 - d * v.x) / k, (y1 - d * v.y) / k]
      c.beginPath(); c.rect(x0, y0, x1 - x0, y1 - y0); c.clip()
      c.clearRect(x0, y0, x1 - x0, y1 - y0)
    } else c.clearRect(0, 0, cv.width, cv.height)
    c.setTransform(d * v.s, 0, 0, d * v.s, d * v.x, d * v.y)

    for (const [other, at] of around) {
      c.save(); c.translate(at.left, at.top)
      c.beginPath(); c.rect(0, 0, other.paper.width * MM, other.paper.height * MM); c.clip()
      drawOther(c, other)
      c.restore()
    }
    drawPaper(c, page.paper)
    if (page.bg && bg) drawBackground(c, page, bg, page.bg.width * MM, page.bg.height * MM)
    if (page.pdf) {
      const w = page.paper.width * MM, h = page.paper.height * MM
      if (pdf) drawBackground(c, page, pdf, w, h)
      else { c.fillStyle = '#64748b'; c.font = '20px system-ui'; c.fillText('Chargement du PDF…', 30, 50) }
    }
    if (hidden) els = els.filter((e) => e.id !== hidden)
    drawElements(c, box ? els.filter((e) => overlaps(elementBox(e), box!)) : els)
    if (page.bookmark) {
      const x = page.paper.width * MM - 52
      c.fillStyle = page.bookmark.color
      c.beginPath(); c.moveTo(x, 0); c.lineTo(x + 30, 0); c.lineTo(x + 30, 66); c.lineTo(x + 15, 52); c.lineTo(x, 66); c.closePath(); c.fill()
    }
    c.restore()
    drawTop()
  }

  function drawTop(predicted: Pt[] = []) {
    const c = ctx(top.current!), a = action.current?.a, v = view.current
    // Les points prévus par le navigateur avancent l'encre sous la pointe ; ils ne sont jamais enregistrés.
    if (a?.k === 'draw') drawElement(c, predicted.length && a.el.type === 'stroke' ? { ...a.el, pts: [...a.el.pts, ...predicted] } : a.el, false)
    if (a?.k === 'capture') {
      const x = Math.min(a.from[0], a.to[0]), y = Math.min(a.from[1], a.to[1]), w = Math.abs(a.to[0] - a.from[0]), h = Math.abs(a.to[1] - a.from[1])
      c.fillStyle = 'rgba(37,99,235,.12)'; c.fillRect(x, y, w, h)
      c.setLineDash([6 / v.s, 4 / v.s]); c.strokeStyle = '#2563eb'; c.lineWidth = 1.5 / v.s; c.strokeRect(x, y, w, h); c.setLineDash([])
    }
    if (a?.k === 'erase' && a.at) {
      // Cercle de la taille réelle de la gomme.
      c.beginPath(); c.arc(a.at[0], a.at[1], eraserRadius(), 0, 7)
      c.fillStyle = 'rgba(148,163,184,.25)'; c.fill(); c.strokeStyle = '#475569'; c.lineWidth = 1 / v.s; c.stroke()
    }
    if (a?.k === 'lasso') {
      c.setLineDash([6 / v.s, 4 / v.s]); c.strokeStyle = '#2563eb'; c.lineWidth = 1.5 / v.s
      c.beginPath(); a.poly.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke()
    }
    const els = a?.k === 'move' || a?.k === 'scale' || a?.k === 'turn' || twist.current ? preview.current : P.current.page.elements
    const b = bounds(els.filter((e) => sel.current.includes(e.id)))
    if (b) {
      c.setLineDash([6 / v.s, 4 / v.s]); c.strokeStyle = '#2563eb'; c.lineWidth = 1.5 / v.s
      c.strokeRect(b.x - 6, b.y - 6, b.w + 12, b.h + 12)
      c.setLineDash([]); c.fillStyle = '#2563eb'
      c.beginPath(); c.arc(b.x + b.w + 6, b.y + b.h + 6, 8 / v.s, 0, 7); c.fill()
      if (chosenImage(els)) {
        // Poignée de rotation, au-dessus de l'image.
        const [hx, hy] = turnHandle(b)
        if (hy < b.y || hy > b.y + b.h) { c.beginPath(); c.moveTo(b.x + b.w / 2, hy < b.y ? b.y - 6 : b.y + b.h + 6); c.lineTo(hx, hy); c.stroke() }
        c.beginPath(); c.arc(hx, hy, 14 / v.s, 0, 7); c.fill()
        c.strokeStyle = '#fff'; c.lineWidth = 2 / v.s
        c.beginPath(); c.arc(hx, hy, 6 / v.s, -0.6, 4.4); c.stroke()
      }
    }
    for (const tool of instruments()) drawInstrument(c, tool)
    if (a?.k === 'compass' && a.el) drawElement(c, a.el, false)
    if (P.current.settings.compass) drawCompass(c, compass.current, v.s)
  }

  /** Sans précision : toute la page si la tablette est droite, toute la largeur si elle est couchée. */
  function fit(mode?: 'width' | 'page') {
    const w = wrap.current!.clientWidth, h = wrap.current!.clientHeight, p = P.current.page.paper
    // En continu, la page la plus large du document doit tenir dans l'écran.
    const widest = continuous() ? Math.max(p.width, ...P.current.stack.map((q) => q.paper.width)) : p.width
    const book = continuous() && !!P.current.settings.spread
    const wide = book ? 2 * widest + GAP / MM : widest
    const across = book ? wide : p.width
    const whole = (h - 24) / (p.height * MM)
    const s = mode === 'width' ? Math.max(0.1, Math.min((w - 24) / (wide * MM), 8))
      : mode === 'page' ? Math.max(0.1, Math.min((w - 24) / (across * MM), whole))
        : Math.max(0.1, Math.min((w - 24) / (wide * MM), w > h ? Infinity : whole, 2))
    view.current = { s, x: (w - p.width * MM * s) / 2, y: 12 }
    if (book) confine()
    const cx = (p.width * MM) / 2, cy = Math.min(p.height * MM, (h / s) / 2)
    poses.current = { ruler: { x: cx, y: cy, angle: 0 }, square: { x: cx - SQUARE / 2, y: cy + 100, angle: 0 }, protractor: { x: cx, y: cy + 80, angle: 0 } }
    compass.current = { x: cx, y: cy, r: 40 * MM, angle: 0 }
    drawBase()
  }

  function zoomAt(k: number, cx: number, cy: number) {
    const v = view.current, s = Math.max(0.2, Math.min(8, v.s * k)), f = s / v.s
    view.current = { s, x: cx - (cx - v.x) * f, y: cy - (cy - v.y) * f }
    confine()
    setEditing(null)
    drawBase()
  }

  const commit = (els: Element[]) => P.current.onChange(els)

  useImperativeHandle(ref, () => ({
    zoom: (k) => zoomAt(k, wrap.current!.clientWidth / 2, wrap.current!.clientHeight / 2),
    fit,
    deselect: () => { setSel([]); drawBase() },
    remove: () => { if (!sel.current.length) return; commit(P.current.page.elements.filter((e) => !sel.current.includes(e.id))); setSel([]) },
    duplicate: () => {
      const copies = P.current.page.elements.filter((e) => sel.current.includes(e.id)).map((e) => ({ ...transform(e, 20, 20), id: uid() }))
      setSel(copies.map((e) => e.id)); commit([...P.current.page.elements, ...copies])
    },
    select: (ids) => { setSel(ids); drawBase() },
    selected: () => sel.current,
    center: () => world([wrap.current!.clientWidth / 2, wrap.current!.clientHeight / 2]),
    copy: () => P.current.page.elements.filter((e) => sel.current.includes(e.id)),
    paste: (els) => {
      // Décalé seulement si l'original est au même endroit sur cette page.
      const here = new Set(P.current.page.elements.map((e) => JSON.stringify(bounds([e]))))
      const shift = els.some((e) => here.has(JSON.stringify(bounds([e])))) ? 24 : 0
      const copies = els.map((e) => ({ ...transform(e, shift, shift), id: uid() }))
      setSel(copies.map((e) => e.id)); commit([...P.current.page.elements, ...copies])
    },
    addNote: (color) => {
      const paper = P.current.page.paper, w = 200, h = 170
      const [cx, cy] = world([wrap.current!.clientWidth / 2, wrap.current!.clientHeight / 2])
      const count = P.current.page.elements.filter((e) => e.type === 'note').length % 5
      const clamp = (v: number, max: number) => Math.max(0, Math.min(v, max))
      const note: Element = { id: uid(), type: 'note', color, size: 18, x: clamp(cx - w / 2 + count * 24, paper.width * MM - w), y: clamp(cy - h / 2 + count * 24, paper.height * MM - h), w, h, text: '' }
      setSel([note.id]); commit([...P.current.page.elements, note])
    },
    recolor: (color) => commit(P.current.page.elements.map((e) => (sel.current.includes(e.id) && e.type !== 'note' ? { ...e, color } : e))),
  }))

  useEffect(() => {
    let width = 0
    const resize = () => {
      if (!wrap.current) return // la page dessinée vient d'être remplacée (classeur)
      const d = window.devicePixelRatio || 1
      for (const cv of [base.current!, top.current!]) {
        cv.width = wrap.current!.clientWidth * d
        cv.height = wrap.current!.clientHeight * d
      }
      painted.current = null // redimensionner efface le canevas
      // Un volet qui s'ouvre ou se ferme change la largeur : la feuille se recentre.
      const changed = width > 0 && width !== wrap.current!.clientWidth
      width = wrap.current!.clientWidth
      if (changed) fit()
      else drawBase()
    }
    const o = new ResizeObserver(resize)
    o.observe(wrap.current!)
    resize()
    return () => o.disconnect()
  }, [])

  useEffect(() => onAssetReady(() => { painted.current = null; drawBase() }), [])

  const { paper, id } = props.page
  useLayoutEffect(() => {
    const move = carried.current
    if (!move || move.id !== id) return
    carried.current = null
    kept.current = id
    const v = view.current
    view.current = { s: v.s, x: v.x + move.left * v.s, y: v.y + move.top * v.s }
    // Les instruments restent à leur place sur l'écran.
    for (const pose of [...Object.values(poses.current), compass.current]) { pose.x -= move.left; pose.y -= move.top }
    painted.current = null
    drawBase()
  }, [id])
  useEffect(() => {
    setSel([]); setEditing(null)
    // Arrivée par défilement : ni recadrage, ni interruption du geste en cours.
    if (kept.current === id) return
    cancelAnimationFrame(glide.current); glide.current = 0
    action.current = null; fit()
  }, [id, paper.width, paper.height])
  useEffect(() => () => { cancelAnimationFrame(glide.current); release() }, [])
  // Passer d'une page à deux (ou l'inverse) recadre.
  const spread = useRef(!!props.settings.spread)
  useEffect(() => {
    if (spread.current === !!props.settings.spread) return
    spread.current = !!props.settings.spread
    fit()
  }, [props.settings.spread])
  // La nouvelle page arrive en glissant, du côté où on la tourne.
  const shownAt = useRef({ id, index: props.index })
  useEffect(() => {
    const before = shownAt.current
    shownAt.current = { id, index: props.index }
    if (kept.current === id) { kept.current = null; return }
    if (before.id === id || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const from = props.index >= before.index ? 60 : -60
    for (const cv of [base.current, top.current]) cv?.animate([{ transform: `translateX(${from}px)`, opacity: 0.35 }, { transform: 'none', opacity: 1 }], { duration: 170, easing: 'ease-out' })
  }, [id])
  useEffect(() => { drawBase() })

  useEffect(() => {
    const track = (e: PointerEvent) => { if (e.pointerType === 'pen') penDown.current = e.type === 'pointerdown' }
    const types = ['pointerdown', 'pointerup', 'pointercancel'] as const
    types.forEach((t) => addEventListener(t, track, true))
    return () => types.forEach((t) => removeEventListener(t, track, true))
  }, [])

  useEffect(() => {
    const el = wrap.current!
    let rest = 0
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      if (e.ctrlKey) zoomAt(Math.exp(-e.deltaY / 200), e.clientX - r.left, e.clientY - r.top)
      else {
        view.current.x -= e.deltaX; view.current.y -= e.deltaY; setEditing(null); confine(); drawBase()
        clearTimeout(rest); rest = window.setTimeout(comeToRest, 120)
      }
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])

  const screen = (e: { clientX: number; clientY: number }): XY => {
    const r = wrap.current!.getBoundingClientRect()
    return [e.clientX - r.left, e.clientY - r.top]
  }
  const world = ([x, y]: XY): XY => [(x - view.current.x) / view.current.s, (y - view.current.y) / view.current.s]

  function point(e: PointerEvent, w: XY): Pt {
    // Seul le stylet fournit une pression fiable ; l'inclinaison élargit le trait du crayon.
    let p = e.pointerType === 'pen' ? e.pressure : 0.5
    const a = action.current?.a
    if (a?.k === 'draw' && a.el.type === 'stroke' && a.el.tool === 'pencil') {
      p = Math.min(1, p + Math.hypot(e.tiltX || 0, e.tiltY || 0) / 180)
    }
    return [w[0], w[1], p]
  }

  function armHold() {
    const a = action.current?.a
    if (!a || a.k !== 'draw' || a.el.type !== 'stroke' || !P.current.settings.autoShape || a.edge !== undefined) return
    clearTimeout(a.hold)
    a.hold = window.setTimeout(() => {
      if (action.current?.a !== a || a.el.type !== 'stroke') return
      const stroke = a.el, pts = stroke.pts, from = pts[0], to = pts[pts.length - 1]
      const r = recognize(pts)
      // Le surligneur ne devient qu'une droite, même tracée un peu de travers ; les stylos gardent aussi les autres formes.
      const chord = Math.hypot(to[0] - from[0], to[1] - from[1])
      const length = pts.reduce((n, p, i) => (i ? n + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0)
      const straight = stroke.tool === 'highlighter' ? chord > 20 / view.current.s && chord > 0.85 * length : r?.kind === 'line'
      if (!straight && (!r || stroke.tool === 'highlighter')) return
      a.snapped = { stroke, at: a.rest ?? [from[0], from[1]] }
      if (straight) {
        // La droite reste un trait du même outil : transparence du surligneur, grain du crayon.
        const pressure = pts.reduce((n, p) => n + p[2], 0) / pts.length
        const [start, end] = r?.kind === 'line' ? r.pts : [from, to]
        a.el = { ...stroke, pts: [[start[0], start[1], pressure], [end[0], end[1], pressure]] }
      } else a.el = { id: stroke.id, type: 'shape', kind: r!.kind, pts: r!.pts, color: stroke.color, size: stroke.size }
      drawTop()
    }, 550)
  }

  function cancel() {
    const a = action.current?.a
    if (a?.k === 'draw') clearTimeout(a.hold)
    action.current = null
    drawBase()
  }

  /** Bouton latéral du S Pen (2) ou extrémité gomme (32). */
  const barrelDown = (e: PointerEvent) => e.pointerType === 'pen' && ((e.buttons & (2 | 32)) !== 0 || e.button === 2 || e.button === 5)
  const eraserRadius = () => P.current.settings.eraser / 2 / view.current.s
  /** Renvoie le même tableau si rien n'est touché. Photos et post-it se suppriment par sélection. */
  function erase(els: Element[], w: XY) {
    let changed = false
    const r = eraserRadius(), around: Box = [w[0] - r, w[1] - r, w[0] + r, w[1] + r]
    const out = els.flatMap((x): Element[] => {
      // Le test rapide du rectangle écarte presque tous les traits d'une page chargée.
      if (x.type === 'image' || x.type === 'note' || !overlaps(elementBox(x), around)) return [x]
      if (x.type === 'stroke' && !P.current.settings.wholeStroke) {
        const pieces = cutStroke(x, w, eraserRadius())
        if (!pieces) return [x]
        changed = true
        return pieces
      }
      if (!hits(x, w, eraserRadius())) return [x]
      changed = true
      return []
    })
    return changed ? out : els
  }

  /** Une feuille glissée bien au-delà de son bord fait passer à la page voisine. */
  /** La feuille a déjà suivi le geste : sa position de départ se retrouve en retirant le glissement. */
  function flipped(dx: number, dy: number) {
    const v = view.current, paper = P.current.page.paper, left = v.x - dx, top = v.y - dy
    return flipDirection({ dx, dy, left, top, right: left + paper.width * MM * v.s, bottom: top + paper.height * MM * v.s, width: wrap.current!.clientWidth, height: wrap.current!.clientHeight })
  }
  /** Efface aussi entre deux positions : un geste rapide ne saute pas de traits. */
  function eraseTo(a: Extract<Action, { k: 'erase' }>, w: XY) {
    const from = a.at ?? w, steps = Math.min(60, Math.max(1, Math.ceil(dist(from, w) / Math.max(1, eraserRadius()))))
    for (let i = 1; i <= steps; i++) a.els = erase(a.els, [from[0] + ((w[0] - from[0]) * i) / steps, from[1] + ((w[1] - from[1]) * i) / steps])
    a.at = w
  }

  function down(e: React.PointerEvent) {
    const ev = e.nativeEvent, s = screen(ev), st = P.current.settings
    if (editingRef.current) { finishText(); return }
    halt()
    // Écrire sur une autre page visible la rend d'abord courante.
    const scrolls = st.tool === 'hand' || ev.button === 1 || (ev.pointerType === 'touch' && !st.finger)
    if (continuous() && !scrolls && !action.current && !onPicture(world(s)) && !(ev.pointerType === 'touch' && (touches.current.size > 0 || Date.now() - penAt.current < 600))) {
      const all = sheets(), [x, y] = world(s), i = pageAt(all, y, x)
      if (i !== anchor() && inside(all[i], x, y)) switchTo(i)
    }
    const w = world(s)
    if (ev.pointerType === 'pen') {
      if (!penAt.current) P.current.onPen()
      penAt.current = Date.now()
      if (action.current && touches.current.has(action.current.id)) cancel() // la paume était arrivée avant le stylet
    }
    if (ev.pointerType === 'touch') {
      // Rejet de la paume : tout contact tactile est ignoré pendant que le stylet écrit.
      if (Date.now() - penAt.current < 600) return
      tap.current = touches.current.size === 0 && !st.finger ? { at: s, t: Date.now() } : null
      touches.current.set(ev.pointerId, s)
      if (touches.current.size > 1) {
        release(); cancel()
        // Deux doigts sur l'image prise en main : ils la font tourner.
        const chosen = chosenImage(P.current.page.elements), points = [...touches.current.values()]
        if (chosen && points.length === 2) {
          const m = world([(points[0][0] + points[1][0]) / 2, (points[0][1] + points[1][1]) / 2]), pad = 60 / view.current.s
          if (m[0] > chosen.x - pad && m[0] < chosen.x + chosen.w + pad && m[1] > chosen.y - pad && m[1] < chosen.y + chosen.h + pad) {
            twist.current = { image: chosen, base: P.current.page.elements, from: angleOf(points) }
            preview.current = P.current.page.elements
          }
        }
        return
      }
    }
    const stale = action.current
    if (stale) {
      // Un nouveau contact du stylet prime toujours : un geste resté sans « fin » ne doit pas bloquer l'écriture.
      if (ev.pointerType !== 'pen') return
      action.current = null
      let els = P.current.page.elements
      if (stale.a.k === 'draw') els = [...els, stale.a.el]
      else if (stale.a.k === 'erase') els = stale.a.els
      if (els !== P.current.page.elements) { commit(els); P.current = { ...P.current, page: { ...P.current.page, elements: els } } }
    }
    wrap.current!.setPointerCapture(ev.pointerId)
    if (ev.pointerType === 'pen') penAt.current = Date.now()
    const start = (a: Action) => { action.current = { id: ev.pointerId, a } }

    if (st.reading) { samples.current = []; follow(s); return start({ k: 'pan', last: s, from: s }) }
    // La poignée de rotation de l'image choisie.
    const picture = st.tool === 'lasso' ? chosenImage(P.current.page.elements) : undefined
    if (picture && dist(w, turnHandle(bounds([picture])!)) < 34 / view.current.s) {
      preview.current = P.current.page.elements
      return start({ k: 'turn', image: picture, from: Math.atan2(w[1] - picture.y - picture.h / 2, w[0] - picture.x - picture.w / 2), base: preview.current })
    }
    // Un tracé choisi se déplace d'abord, même sous un instrument.
    if (st.tool === 'lasso' && sel.current.length) {
      const chosen = P.current.page.elements.filter((x) => sel.current.includes(x.id)), b = bounds(chosen)
      if (b && w[0] >= b.x - 8 && w[0] <= b.x + b.w + 8 && w[1] >= b.y - 8 && w[1] <= b.y + b.h + 8) {
        preview.current = P.current.page.elements
        return start({ k: 'move', from: w, base: preview.current, box: b })
      }
    }
    // Le compas passe avant les instruments plats : il se pose dessus pour prendre une mesure.
    const part = st.compass ? grabCompass(compass.current, w, view.current.s) : null
    if (part) {
      const c = compass.current
      const el = part === 'trace'
        ? { id: uid(), type: 'stroke' as const, tool: (['ball', 'fountain', 'pencil', 'highlighter'] as const).find((t) => t === st.tool) ?? 'ball', color: st.color, size: st.size, pts: arcPoints(c, c.angle, 0) }
        : undefined
      return start({ k: 'compass', part, last: w, from: c.angle, sweep: 0, el })
    }
    for (const tool of instruments().reverse()) {
      const held = grab(tool, w)
      if (held) return start({ k: 'ruler', tool, last: w, rotate: held.rotate, want: { ...tool.pose } })
    }
    const barrel = barrelDown(ev) || (ev.pointerType === 'pen' && Date.now() - hover.current < 150)
    const tool: Tool = barrel ? 'eraser' : st.tool
    if (tool !== 'eraser' && tool !== 'capture' && (imageUnder(s, false) || backdrop(s, false))) {
      release()
      press.current = { id: ev.pointerId, at: s, timer: window.setTimeout(hold, 450) }
    }
    if (tool === 'hand' || ev.button === 1 || (ev.pointerType === 'touch' && !st.finger)) { samples.current = []; follow(s); return start({ k: 'pan', last: s, from: s }) }

    const els = P.current.page.elements
    if (tool === 'capture') {
      start({ k: 'capture', from: w, to: w })
    } else if (tool === 'eraser') {
      start({ k: 'erase', els: erase(els, w), at: w })
    } else if (tool === 'lasso') {
      const chosen = els.filter((x) => sel.current.includes(x.id)), b = bounds(chosen)
      if (b && dist(w, [b.x + b.w + 6, b.y + b.h + 6]) < 20 / view.current.s) {
        preview.current = els; start({ k: 'scale', from: w, base: els, box: b })
      } else if (b && w[0] >= b.x - 8 && w[0] <= b.x + b.w + 8 && w[1] >= b.y - 8 && w[1] <= b.y + b.h + 8) {
        preview.current = els; start({ k: 'move', from: w, base: els, box: b })
      } else { setSel([]); start({ k: 'lasso', poly: [w] }) }
    } else if (tool === 'comment') {
      e.preventDefault()
      P.current.onComment(w, [...els].reverse().find((x) => x.type === 'comment' && hits(x, w, 4)))
    } else if (tool === 'text') {
      e.preventDefault()
      const old = [...els].reverse().find((x) => x.type === 'text' && hits(x, w, 4))
      const t = old?.type === 'text' ? old : null
      // Toucher un post-it avec l'outil Texte : on tape dans le post-it.
      const note = !t && [...els].reverse().find((x) => x.type === 'note' && hits(x, w, 0))
      if (note) { P.current.onNote(note.id); return }
      const at: XY = t ? [t.x, t.y] : w, v = view.current
      setEditing({ id: t?.id ?? null, x: at[0], y: at[1], text: t?.text ?? '', left: at[0] * v.s + v.x, top: at[1] * v.s + v.y, size: t?.size ?? 10 + st.size * 4, color: t?.color ?? st.color })
    } else if (tool === 'line' || tool === 'rect' || tool === 'ellipse') {
      start({ k: 'draw', el: { id: uid(), type: 'shape', kind: tool, color: st.color, size: st.size, pts: [w, w] } })
    } else {
      let edge: ((q: XY) => XY) | undefined
      for (const instrument of instruments().reverse()) if ((edge = snapper(instrument, w, st.size / 2))) break
      const size = tool === 'highlighter' ? st.size * 6 : st.size
      const first = edge ? edge(w) : w
      // Un surligneur noir masquerait le texte : jaune tant qu'une autre couleur n'est pas choisie.
      const color = tool === 'highlighter' && st.color === '#111827' ? '#facc15' : st.color
      start({ k: 'draw', edge, el: { id: uid(), type: 'stroke', tool, color, size, pts: [] } })
      const a = action.current!.a as Extract<Action, { k: 'draw' }>
      ;(a.el as Extract<Element, { type: 'stroke' }>).pts.push(point(ev, first))
      armHold()
    }
    drawBase()
  }

  function move(e: React.PointerEvent) {
    const ev = e.nativeEvent
    if (ev.pointerType === 'pen') penAt.current = Date.now()
    if (touches.current.has(ev.pointerId)) {
      const before = [...touches.current.values()]
      touches.current.set(ev.pointerId, screen(ev))
      if (twist.current) {
        const t = twist.current
        if (touches.current.size === 2) { spin(t.base, t.image, angleOf([...touches.current.values()]) - t.from); drawBase() }
        return
      }
      if (touches.current.size === 2) {
        const after = [...touches.current.values()]
        const mid = (p: XY[]): XY => [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2]
        const m0 = mid(before), m1 = mid(after)
        twoFingers.current = { from: twoFingers.current?.from ?? m0, to: m1, zoom: twoFingers.current?.zoom ?? view.current.s }
        view.current.x += m1[0] - m0[0]; view.current.y += m1[1] - m0[1]
        confine(); follow(m1)
        zoomAt(dist(after[0], after[1]) / (dist(before[0], before[1]) || 1), m1[0], m1[1])
        return
      }
    }
    // Un appui long demande de ne pas bouger.
    if (press.current?.id === ev.pointerId && dist(press.current.at, screen(ev)) > 14) release()
    let cur = action.current
    // Samsung : bouton du S Pen enfoncé, le contact arrive sans « pointerdown », seulement des mouvements.
    if (ev.pointerType === 'pen') {
      if (cur?.loose && !(ev.buttons & 1)) return up(e)
      if (!cur && ev.buttons & 1 && !penDown.current && !editingRef.current && !P.current.settings.reading) {
        cur = action.current = { id: ev.pointerId, loose: true, a: { k: 'erase', els: P.current.page.elements } }
      }
    }
    if (!cur) { if (ev.pointerType === 'pen') hover.current = barrelDown(ev) ? Date.now() : 0 }
    if (!cur || cur.id !== ev.pointerId) return
    let a = cur.a
    // Bouton enfoncé alors que la pointe est déjà posée : on passe à la gomme.
    if (a.k === 'draw' && barrelDown(ev)) {
      clearTimeout(a.hold)
      let els = P.current.page.elements
      // Un trait à peine commencé est abandonné, sinon il est conservé avant d'effacer.
      if (a.el.type === 'stroke' && a.el.pts.length > 6) { els = [...els, a.el]; commit(els); P.current = { ...P.current, page: { ...P.current.page, elements: els } } }
      a = cur.a = { k: 'erase', els }
    }
    const events = ev.getCoalescedEvents?.() ?? []
    for (const c of events.length ? events : [ev]) {
      const s = screen(c), w = world(s)
      if (a.k === 'pan') {
        view.current.x += s[0] - a.last[0]; view.current.y += s[1] - a.last[1]; a.last = s
        confine(); follow(s)
      } else if (a.k === 'turn') {
        const i = a.image
        spin(a.base, i, Math.atan2(w[1] - i.y - i.h / 2, w[0] - i.x - i.w / 2) - a.from)
      } else if (a.k === 'ruler') {
        // La position voulue suit le stylet ; la position réelle s'arrête contre les autres instruments.
        if (a.rotate) turn({ ...a.tool, pose: a.want }, w)
        else { a.want.x += w[0] - a.last[0]; a.want.y += w[1] - a.last[1]; a.last = w }
        settle(a.tool, instruments().filter((t) => t.kind !== a.tool.kind), a.want, !a.rotate)
      } else if (a.k === 'compass') {
        const c = compass.current
        if (a.part === 'open') openCompass(c, w, view.current.s)
        else if (a.part === 'move') { c.x += w[0] - a.last[0]; c.y += w[1] - a.last[1] }
        else if (a.el) {
          a.sweep = Math.max(-2 * Math.PI, Math.min(2 * Math.PI, a.sweep + turned(c.angle, Math.atan2(w[1] - c.y, w[0] - c.x))))
          c.angle = a.from + a.sweep
          a.el.pts = arcPoints(c, a.from, a.sweep)
        }
        a.last = w
      } else if (a.k === 'draw') {
        if (a.snapped) {
          // Le stylet repart après la pause : l'utilisateur écrivait encore, on reprend son trait.
          if (dist(a.snapped.at, w) < 24 / view.current.s) continue
          a.el = a.snapped.stroke; a.snapped = undefined
        }
        if (a.el.type === 'shape') a.el = { ...a.el, pts: [a.el.pts[0], w] }
        else if (a.el.type === 'stroke') {
          const q = a.edge ? a.edge(w) : w
          a.el.pts.push(point(c, q))
          // Immobile = resté près du même point. Comparer deux points voisins échouait en traçant lentement.
          if (!a.rest || dist(a.rest, q) > 6 / view.current.s) { a.rest = q; armHold() }
        }
      } else if (a.k === 'erase') eraseTo(a, w)
      else if (a.k === 'capture') a.to = w
      else if (a.k === 'lasso') a.poly.push(w)
      else {
        const k = a.k === 'scale' ? Math.max(0.1, dist(w, [a.box.x, a.box.y]) / (dist(a.from, [a.box.x, a.box.y]) || 1)) : 1
        const dx = a.k === 'move' ? w[0] - a.from[0] : 0, dy = a.k === 'move' ? w[1] - a.from[1] : 0
        preview.current = a.base.map((x) => (sel.current.includes(x.id) ? transform(x, dx, dy, k, a.box.x, a.box.y) : x))
      }
    }
    let predicted: Pt[] = []
    if (a.k === 'draw' && a.el.type === 'stroke' && a.edge === undefined && !a.snapped) predicted = (ev.getPredictedEvents?.() ?? []).slice(0, 3).map((p) => point(p, world(screen(p))))
    if (a.k === 'draw' || a.k === 'lasso' || a.k === 'capture' || a.k === 'compass') drawTop(predicted)
    else drawBase()
  }

  /** Image située sous le point touché, la plus haute d'abord. */
  const imageAt = (w: XY) => [...P.current.page.elements].reverse().find((x) => x.type === 'image' && inPolygon(w, outline(x)))

  /** L'image sous le doigt, y compris sur une page voisine en défilement continu (qui devient alors courante). */
  function imageUnder(at: XY, take: boolean): ImageElement | null {
    const p = world(at)
    if (continuous()) {
      const all = sheets(), i = pageAt(all, p[1], p[0])
      if (i !== anchor() && inside(all[i], p[0], p[1])) {
        const q: XY = [p[0] - all[i].left, p[1] - all[i].top]
        const there = [...P.current.stack[i].elements].reverse().find((x): x is ImageElement => x.type === 'image' && inPolygon(q, outline(x)))
        if (!there || !take) return there ?? null
        switchTo(i)
      }
    }
    return (imageAt(world(at)) as ImageElement | undefined) ?? null
  }

  /** Le point touche-t-il l'image de fond d'une page qui n'est qu'une image importée ? */
  function backdrop(at: XY, take: boolean): boolean {
    let p = world(at)
    if (continuous()) {
      const all = sheets(), i = pageAt(all, p[1], p[0])
      if (i !== anchor() && inside(all[i], p[0], p[1])) {
        if (!liftable(P.current.stack[i])) return false
        if (!take) return true
        switchTo(i)
        p = world(at)
      }
    }
    if (!liftable(P.current.page)) return false
    const f = frameOf(P.current.page)
    return p[0] >= f.x && p[0] <= f.x + f.w && p[1] >= f.y && p[1] <= f.y + f.h
  }

  /** La seule image sélectionnée, s'il y en a une. */
  const chosenImage = (els: Element[]) => (sel.current.length === 1 ? els.find((x): x is ImageElement => x.type === 'image' && x.id === sel.current[0]) : undefined)
  /**
   * La poignée de rotation est au-dessus de l'image ; en dessous si la barre de l'objet la cache ;
   * et posée sur l'image, en haut de l'écran, quand celle-ci est plus grande que lui.
   */
  function turnHandle(b: { x: number; y: number; w: number; h: number }): XY {
    const v = view.current
    let y = (b.y * v.s + v.y) - 36
    if (y <= 80) {
      const below = (b.y + b.h) * v.s + v.y + 36
      y = below < wrap.current!.clientHeight - 30 ? below : 110
    }
    return [b.x + b.w / 2, (y - v.y) / v.s]
  }
  /** Sur l'image choisie ou sa poignée : le geste est pour elle, même si la poignée dépasse sur la page voisine. */
  function onPicture(w: XY) {
    const picture = P.current.settings.tool === 'lasso' ? chosenImage(P.current.page.elements) : undefined
    if (!picture) return false
    const b = bounds([picture])!
    return dist(w, turnHandle(b)) < 34 / view.current.s || (w[0] >= b.x - 8 && w[0] <= b.x + b.w + 14 && w[1] >= b.y - 8 && w[1] <= b.y + b.h + 14)
  }
  function release() {
    if (press.current) clearTimeout(press.current.timer)
    press.current = null
  }
  /** Appui long : l'image vient sous le doigt ou le stylet, qui la déplace sans se relever. */
  function hold() {
    const held = press.current
    press.current = null
    if (!held) return
    if (action.current?.a.k === 'draw') clearTimeout(action.current.a.hold)
    action.current = null
    samples.current = []
    let image = imageUnder(held.at, true) ?? undefined
    if (!image && backdrop(held.at, true)) flushSync(() => { image = P.current.onLift() })
    if (!image) return
    const els = P.current.page.elements
    preview.current = els
    setSel([image.id])
    action.current = { id: held.id, a: { k: 'move', from: world(held.at), base: els, box: bounds([image])! } }
    navigator.vibrate?.(20)
    P.current.onPick(image.id)
    drawBase()
  }
  const angleOf = (p: XY[]) => Math.atan2(p[1][1] - p[0][1], p[1][0] - p[0][0])
  /** L'image suit le geste (`angle` en radians depuis son début). */
  function spin(base: Element[], image: ImageElement, angle: number) {
    const turnedBy = Math.atan2(Math.sin(angle), Math.cos(angle)) * (180 / Math.PI)
    preview.current = base.map((x) => (x.id === image.id ? spinImage(image, turnedBy) : x))
  }

  function up(e: React.PointerEvent) {
    const ev = e.nativeEvent
    release()
    touches.current.delete(ev.pointerId)
    if (twist.current && !touches.current.size) {
      const t = twist.current
      twist.current = null
      if (preview.current !== t.base) commit(preview.current)
      else drawBase()
      return
    }
    if (twoFingers.current && !touches.current.size) {
      const g = twoFingers.current
      // Un pincement pour agrandir ne tourne pas la page.
      const to = !continuous() && ev.type === 'pointerup' && Math.abs(view.current.s / g.zoom - 1) < 0.08 ? flipped(g.to[0] - g.from[0], g.to[1] - g.from[1]) : 0
      const zoomed = Math.abs(view.current.s / g.zoom - 1) >= 0.08
      twoFingers.current = null
      if (to) P.current.onFlip(to)
      else if (zoomed) { samples.current = []; comeToRest() } else fling()
    }
    // Double toucher du doigt : bascule stylo / gomme.
    if (ev.pointerType === 'touch' && tap.current) {
      const t = tap.current; tap.current = null
      if (ev.type === 'pointerup' && Date.now() - t.t < 250 && dist(t.at, screen(ev)) < 15) {
        const prev = lastTap.current
        if (prev && Date.now() - prev.t < 400 && dist(prev.at, t.at) < 40) { lastTap.current = null; P.current.onDoubleTap() }
        else lastTap.current = { at: t.at, t: Date.now() }
      }
    }
    if (ev.pointerType === 'pen') penAt.current = Date.now()
    const cur = action.current
    if (!cur || cur.id !== ev.pointerId) return
    if (ev.type === 'pointercancel') return cancel()
    const a = cur.a, els = P.current.page.elements
    action.current = null
    if (a.k === 'draw') {
      clearTimeout(a.hold)
      const empty = a.el.type === 'shape' && !a.snapped && dist(a.el.pts[0], a.el.pts[1]) < 3
      if (!empty) commit([...els, a.el])
      if (!empty && a.edge) P.current.onTraced?.(a.el.id)
    } else if (a.k === 'compass') {
      if (a.el && Math.abs(a.sweep) * compass.current.r > 4) { commit([...els, a.el]); P.current.onTraced?.(a.el.id) }
    }
    else if (a.k === 'erase') { if (a.els !== els) commit(a.els) }
    else if (a.k === 'pan') {
      if (continuous()) { fling(); return }
      const at = screen(ev), to = ev.type === 'pointerup' ? flipped(at[0] - a.from[0], at[1] - a.from[1]) : 0
      if (to) P.current.onFlip(to)
    }
    else if (a.k === 'lasso') {
      // Un simple toucher (sans entourer) prend l'image qui est dessous.
      const first = a.poly[0], still = a.poly.every((p) => dist(p, first) * view.current.s < 10)
      const image = still ? imageAt(first) : undefined
      if (image) { setSel([image.id]); drawBase() } else setSel(lassoSelect(els, a.poly))
    }
    else if (a.k === 'capture') {
      const area = { x: Math.min(a.from[0], a.to[0]), y: Math.min(a.from[1], a.to[1]), w: Math.abs(a.to[0] - a.from[0]), h: Math.abs(a.to[1] - a.from[1]) }
      if (area.w > 8 && area.h > 8) P.current.onCapture(area)
    }
    else if (a.k === 'move' || a.k === 'scale' || a.k === 'turn') { if (preview.current !== a.base) commit(preview.current) }
    drawBase()
  }

  function finishText() {
    const t = editingRef.current
    if (!t) return
    editingRef.current = null
    setEditing(null)
    const els = P.current.page.elements, old = els.find((e) => e.id === t.id)
    const text = t.text.trimEnd()
    if (old?.type === 'text' && old.text === text) return
    if (!text && !old) return
    const next: Element = { id: t.id ?? uid(), type: 'text', x: t.x, y: t.y, size: t.size, color: t.color, text, ...(old?.type === 'text' && old.cover ? { cover: old.cover } : {}) }
    commit(!text ? els.filter((e) => e !== old) : old ? els.map((e) => (e === old ? next : e)) : [...els, next])
  }

  const marks = P.current.settings.marks !== false
  return (
    <>
    {marks && <><canvas className="marks across" ref={across} aria-hidden="true" /><canvas className="marks upright" ref={upright} aria-hidden="true" /><span className="marks corner" aria-hidden="true" /></>}
    <div className={marks ? 'canvas marked' : 'canvas'} ref={wrap} data-testid="canvas" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={(e) => { if (action.current?.loose) up(e) }} onContextMenu={(e) => e.preventDefault()}>
      <canvas ref={base} />
      <canvas ref={top} />
      {editing && (
        <textarea
          autoFocus aria-label="Texte de la note" value={editing.text}
          style={{ left: editing.left, top: editing.top, fontSize: editing.size * view.current.s, color: editing.color }}
          rows={editing.text.split('\n').length} cols={Math.max(12, ...editing.text.split('\n').map((l) => l.length + 2))}
          onPointerDown={(e) => e.stopPropagation()}
          onChange={(e) => setEditing({ ...editing, text: e.target.value })}
          onBlur={finishText}
          onKeyDown={(e) => { if (e.key === 'Escape') finishText() }}
        />
      )}
    </div>
    </>
  )
})
