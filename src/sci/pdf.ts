/** PDF d'une démonstration. Le texte est dessiné en image pour garder tous les symboles mathématiques. */
import { PDFDocument } from 'pdf-lib'

const W = 1240, H = 1754, MARGIN = 90, LINE = 34

function wrap(ctx: CanvasRenderingContext2D, line: string, width: number) {
  const out: string[] = []
  let current = ''
  for (const word of line.split(/(?<=\s)/)) {
    if (current && ctx.measureText(current + word).width > width) { out.push(current); current = '' }
    current += word
    while (ctx.measureText(current).width > width) {
      let i = current.length - 1
      while (i > 1 && ctx.measureText(current.slice(0, i)).width > width) i--
      out.push(current.slice(0, i)); current = current.slice(i)
    }
  }
  out.push(current)
  return out
}

export async function textPdf(text: string): Promise<Blob> {
  const doc = await PDFDocument.create()
  const canvas = document.createElement('canvas')
  canvas.width = W; canvas.height = H
  const ctx = canvas.getContext('2d')!
  const font = '24px system-ui, sans-serif'
  ctx.font = font
  const lines = text.split('\n').flatMap((l) => wrap(ctx, l.replace(/\t/g, '   '), W - 2 * MARGIN))
  const perPage = Math.floor((H - 2 * MARGIN) / LINE) - 2
  for (let start = 0, page = 1; start < lines.length; start += perPage, page++) {
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H)
    ctx.fillStyle = '#111'; ctx.font = font
    lines.slice(start, start + perPage).forEach((l, i) => ctx.fillText(l, MARGIN, MARGIN + i * LINE))
    ctx.fillStyle = '#666'; ctx.fillText(`Civil Notes AI — page ${page} / ${Math.ceil(lines.length / perPage)}`, MARGIN, H - MARGIN / 2)
    const jpg = await doc.embedJpg(canvas.toDataURL('image/jpeg', 0.92))
    doc.addPage([595.28, 841.89]).drawImage(jpg, { x: 0, y: 0, width: 595.28, height: 841.89 })
  }
  return new Blob([(await doc.save()) as BlobPart], { type: 'application/pdf' })
}

/** Le texte affiché d'un résultat, sans les boutons. */
export function resultText(box: HTMLElement) {
  return [...box.children].filter((e) => !e.matches('.sci-levels, .sci-row, [role="status"], svg, .sci-diagrams')).map((e) => (e as HTMLElement).innerText.trim().replace(/\n{2,}/g, "\n")).filter(Boolean).join('\n\n')
}

/** Le schéma affiché (diagramme d'un portique), en image. */
export async function drawingOf(box: HTMLElement): Promise<Blob | undefined> {
  const svg = box.querySelector<SVGSVGElement>('.sci-diagrams svg')
  if (!svg) return
  const [, , w, h] = svg.getAttribute('viewBox')!.split(' ').map(Number)
  const copy = svg.cloneNode(true) as SVGSVGElement
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  copy.setAttribute('width', String(w)); copy.setAttribute('height', String(h))
  copy.setAttribute('style', 'color:#111827; font-family:system-ui, sans-serif')
  const image = new Image()
  image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(copy))
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(w); canvas.height = Math.round(h)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  return new Promise((ok) => canvas.toBlob((b) => ok(b!), 'image/png'))
}
