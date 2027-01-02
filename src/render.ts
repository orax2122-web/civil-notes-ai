import { getStroke } from 'perfect-freehand'
import { type Page, MM, type Element, type ImageElement, type Paper } from './model'
import { hits, outline } from './geometry'
import { imageFor } from './assets'

export function drawPaper(c: CanvasRenderingContext2D, p: Paper) {
  const W = p.width * MM, H = p.height * MM, m = p.margin * MM
  c.save()
  c.fillStyle = p.color
  c.fillRect(0, 0, W, H)
  c.beginPath(); c.rect(0, 0, W, H); c.clip()
  c.strokeStyle = c.fillStyle = p.lineColor
  const line = (x1: number, y1: number, x2: number, y2: number, w = 0.7) => {
    c.lineWidth = w; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke()
  }
  /** Quadrillage de pas `step` mm, avec trait renforcé tous les `major` pas. */
  const grid = (step: number, major = 0, alpha = 1, x0 = 0, y0 = 0, x1 = W, y1 = H) => {
    const s = step * MM
    for (let i = 0, x = x0; x <= x1 + 0.01; x = x0 + ++i * s) {
      const big = major > 0 && i % major === 0
      c.globalAlpha = big ? 1 : alpha; line(x, y0, x, y1, big ? 1 : 0.6)
    }
    for (let i = 0, y = y0; y <= y1 + 0.01; y = y0 + ++i * s) {
      const big = major > 0 && i % major === 0
      c.globalAlpha = big ? 1 : alpha; line(x0, y, x1, y, big ? 1 : 0.6)
    }
    c.globalAlpha = 1
  }
  const dots = (step: number) => {
    for (let x = step * MM; x < W; x += step * MM)
      for (let y = step * MM; y < H; y += step * MM) c.fillRect(x - 0.9, y - 0.9, 1.8, 1.8)
  }
  const marginLine = () => { c.save(); c.strokeStyle = '#d9776b'; line(m, 0, m, H, 1); c.restore() }

  switch (p.template) {
    case 'lined':
      for (let y = m + 8 * MM; y < H - m / 2; y += 8 * MM) line(0, y, W, y)
      marginLine(); break
    case 'grid': grid(5); break
    case 'dots': dots(5); break
    case 'millimetre': grid(1, 10, 0.35); break
    case 'large': // réglure à grands carreaux (8 mm, interlignes de 2 mm)
      grid(2, 4, 0.3); marginLine(); break
    case 'technical': {
      grid(5, 2, 0.35, m, m, W - m, H - m)
      c.save(); c.strokeStyle = c.fillStyle = '#334155'; c.lineWidth = 1.4
      c.strokeRect(m, m, W - 2 * m, H - 2 * m)
      const cw = Math.min(90 * MM, W - 2 * m), ch = 24 * MM, x = W - m - cw, y = H - m - ch
      c.fillStyle = p.color; c.fillRect(x, y, cw, ch); c.strokeRect(x, y, cw, ch)
      line(x, y + ch / 2, x + cw, y + ch / 2, 1); line(x + cw / 2, y + ch / 2, x + cw / 2, y + ch, 1)
      c.fillStyle = '#334155'; c.font = '10px sans-serif'
      c.fillText('Titre', x + 5, y + 13); c.fillText('Échelle', x + 5, y + ch / 2 + 13)
      c.fillText('Date', x + cw / 2 + 5, y + ch / 2 + 13)
      c.restore(); break
    }
    case 'axes': {
      grid(5, 2, 0.4)
      c.save(); c.strokeStyle = c.fillStyle = '#334155'
      const s = 10 * MM, cx = Math.round(W / 2 / s) * s, cy = Math.round(H / 2 / s) * s
      line(m, cy, W - m, cy, 1.6); line(cx, H - m, cx, m, 1.6)
      line(W - m, cy, W - m - 9, cy - 5, 1.6); line(W - m, cy, W - m - 9, cy + 5, 1.6)
      line(cx, m, cx - 5, m + 9, 1.6); line(cx, m, cx + 5, m + 9, 1.6)
      c.font = '14px serif'; c.fillText('x', W - m - 8, cy + 18); c.fillText('y', cx + 9, m + 10); c.fillText('O', cx - 14, cy + 15)
      c.restore(); break
    }
    case 'circuit': dots(5); grid(25, 0, 0.45); break
    case 'math': {
      grid(5, 0, 0.6)
      c.save(); c.strokeStyle = '#334155'; line(m + 10 * MM, 0, m + 10 * MM, H, 1.2); line(0, m + 5 * MM, W, m + 5 * MM, 1.2); c.restore()
      break
    }
  }
  c.restore()
}

/** Un trait terminé ne change plus (toute retouche crée un nouvel objet) : son contour n'est calculé qu'une fois. */
const paths = new WeakMap<Element, Path2D>()
function cachedPath(e: Extract<Element, { type: 'stroke' }>) {
  let p = paths.get(e)
  if (!p) paths.set(e, (p = strokePath(e)))
  return p
}

export function strokePath(e: Extract<Element, { type: 'stroke' }>, done = true) {
  const o = {
    ball: { thinning: 0.2, k: 1 }, fountain: { thinning: 0.7, k: 1.5 },
    pencil: { thinning: 0.45, k: 1 }, highlighter: { thinning: 0, k: 1 },
  }[e.tool]
  const pts = getStroke(e.pts, {
    size: e.size * o.k, thinning: o.thinning, smoothing: 0.5, streamline: 0.25,
    simulatePressure: false, last: done,
  })
  const path = new Path2D()
  if (!pts.length) return path
  path.moveTo(pts[0][0], pts[0][1])
  for (let i = 1; i < pts.length; i++) {
    const [x, y] = pts[i], [nx, ny] = pts[(i + 1) % pts.length]
    path.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2)
  }
  path.closePath()
  return path
}

/** Coupe un texte en lignes qui tiennent dans la largeur donnée. */
function wrapText(c: CanvasRenderingContext2D, text: string, width: number) {
  return text.split('\n').flatMap((paragraph) => {
    const lines: string[] = []
    let current = ''
    for (const word of paragraph.split(' ')) {
      const next = current ? `${current} ${word}` : word
      if (current && c.measureText(next).width > width) { lines.push(current); current = word } else current = next
    }
    return [...lines, current]
  })
}

export function drawElement(c: CanvasRenderingContext2D, e: Element, done = true) {
  c.save()
  c.fillStyle = c.strokeStyle = e.color
  if (e.type === 'stroke') {
    if (e.tool === 'highlighter') { c.globalAlpha = 0.35; c.globalCompositeOperation = 'multiply' }
    if (e.tool === 'pencil') c.globalAlpha = 0.72
    c.fill(done ? cachedPath(e) : strokePath(e, false))
  } else if (e.type === 'shape') {
    c.lineWidth = e.size; c.lineJoin = c.lineCap = 'round'
    c.beginPath()
    outline(e).forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
    c.stroke()
  } else if (e.type === 'image') {
    drawImage(c, e, imageFor(e.asset))
  } else if (e.type === 'comment') {
    const s = e.size
    c.fillStyle = '#fbbf24'; c.strokeStyle = '#92400e'; c.lineWidth = 1.2
    c.beginPath(); c.moveTo(e.x, e.y); c.lineTo(e.x + s, e.y); c.lineTo(e.x + s, e.y + s * 0.75)
    c.lineTo(e.x + s * 0.4, e.y + s * 0.75); c.lineTo(e.x + s * 0.15, e.y + s); c.lineTo(e.x + s * 0.15, e.y + s * 0.75)
    c.lineTo(e.x, e.y + s * 0.75); c.closePath(); c.fill(); c.stroke()
    c.beginPath()
    for (const k of [0.22, 0.38, 0.54]) { c.moveTo(e.x + s * 0.18, e.y + s * k); c.lineTo(e.x + s * 0.82, e.y + s * k) }
    c.stroke()
  } else if (e.type === 'note') {
    c.shadowColor = 'rgba(0,0,0,.25)'; c.shadowBlur = 8; c.shadowOffsetY = 3
    c.fillRect(e.x, e.y, e.w, e.h)
    c.shadowColor = 'transparent'
    c.fillStyle = 'rgba(0,0,0,.08)'; c.fillRect(e.x, e.y, e.w, e.size * 1.2)
    c.beginPath(); c.rect(e.x, e.y, e.w, e.h); c.clip()
    c.fillStyle = '#111827'; c.font = `${e.size}px system-ui, sans-serif`; c.textBaseline = 'top'
    wrapText(c, e.text, e.w - 20).forEach((l, i) => c.fillText(l, e.x + 10, e.y + e.size * 1.6 + i * e.size * 1.3))
  } else {
    if (e.cover) { c.fillStyle = '#fff'; c.fillRect(e.x, e.y, e.cover[0], e.cover[1]); c.fillStyle = e.color }
    c.font = `${e.size}px system-ui, sans-serif`
    c.textBaseline = 'top'
    e.text.split('\n').forEach((l, i) => c.fillText(l, e.x, e.y + i * e.size * 1.3))
  }
  c.restore()
}

/** Les surligneurs passent sous l'encre. */
export const isHighlight = (e: Element) => e.type === 'stroke' && e.tool === 'highlighter'

export function drawElements(c: CanvasRenderingContext2D, els: Element[]) {
  for (const e of els) if (e.type === 'image') drawElement(c, e)
  // Un surlignage fait sur un post-it reste au-dessus de lui.
  const notes: Element[] = [], onNote = new Set<Element>()
  for (const e of els) {
    if (e.type === 'note') notes.push(e)
    else if (isHighlight(e) && e.type === 'stroke' && notes.some((n) => hits(n, [e.pts[0][0], e.pts[0][1]], 0))) onNote.add(e)
  }
  for (const e of els) if (isHighlight(e) && !onNote.has(e)) drawElement(c, e)
  for (const e of els) if (e.type !== 'image' && (!isHighlight(e) || onNote.has(e))) drawElement(c, e)
}

/** Photo avec ses retouches : rotation, puis recadrage, puis luminosité. */
export function drawImage(c: CanvasRenderingContext2D, e: ImageElement, img: CanvasImageSource & { width: number; height: number } | null) {
  c.save()
  if (e.tilt) {
    const cx = e.x + e.w / 2, cy = e.y + e.h / 2
    c.translate(cx, cy); c.rotate((e.tilt * Math.PI) / 180); c.translate(-cx, -cy)
  }
  if (!img) {
    c.fillStyle = '#e2e8f0'; c.fillRect(e.x, e.y, e.w, e.h)
    c.restore(); return
  }
  const { l, t, r, b } = e.crop
  // Taille de la photo entière (non recadrée) dans le repère de la page.
  const fullW = e.w / (1 - l - r), fullH = e.h / (1 - t - b)
  c.beginPath(); c.rect(e.x, e.y, e.w, e.h); c.clip()
  c.filter = `brightness(${e.brightness})`
  c.translate(e.x - l * fullW + fullW / 2, e.y - t * fullH + fullH / 2)
  c.rotate((e.rotate * Math.PI) / 180)
  const side = e.rotate % 180 !== 0
  const w = side ? fullH : fullW, h = side ? fullW : fullH
  c.drawImage(img, -w / 2, -h / 2, w, h)
  c.restore()
}

/** Fond d'une page importée (PDF, Word, image) : à sa place et dans son sens. `w`, `h` : taille tant qu'on n'a rien changé. */
export function drawBackground(c: CanvasRenderingContext2D, page: Page, image: CanvasImageSource, w: number, h: number) {
  const f = page.frame
  if (!f) return c.drawImage(image, 0, 0, w, h)
  const [iw, ih] = f.turn % 180 ? [f.h, f.w] : [f.w, f.h]
  c.save()
  c.translate(f.x + f.w / 2, f.y + f.h / 2)
  c.rotate((f.turn * Math.PI) / 180)
  c.drawImage(image, -iw / 2, -ih / 2, iw, ih)
  c.restore()
}
