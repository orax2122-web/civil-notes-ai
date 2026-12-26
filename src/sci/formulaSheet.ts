/** Images du formulaire, à poser sur les pages d'un cahier. */
import { SHAPES, svgOf, type Shape } from './shapes'

async function picture(shape: Shape, width: number) {
  const image = new Image()
  image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgOf(shape, width))
  await image.decode()
  return image
}
const png = (canvas: HTMLCanvasElement) => new Promise<Blob>((ok) => canvas.toBlob((b) => ok(b!), 'image/png'))
function blank(w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w; canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h)
  return { canvas, ctx }
}

/** Le dessin d'une seule figure. */
export async function figureImage(shape: Shape) {
  const { canvas, ctx } = blank(400, 280)
  ctx.drawImage(await picture(shape, 400), 0, 0)
  return png(canvas)
}

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number) {
  const out: string[] = []
  let current = ''
  for (const word of text.split(' ')) {
    const next = current ? `${current} ${word}` : word
    if (current && ctx.measureText(next).width > width) { out.push(current); current = word } else current = next
  }
  return [...out, current]
}

/** Feuilles A4 : deux colonnes, six figures par page. */
export async function formulaPages(): Promise<Blob[]> {
  const W = 1240, H = 1754, M = 60, column = (W - 2 * M) / 2, row = 530
  const pages: Blob[] = []
  for (const family of ['plane', 'solid'] as const) {
    const list = SHAPES.filter((s) => s.family === family)
    for (let start = 0; start < list.length; start += 6) {
      const { canvas, ctx } = blank(W, H)
      ctx.fillStyle = '#1f4e8c'; ctx.font = 'bold 40px system-ui, sans-serif'
      ctx.fillText(`Formulaire — ${family === 'plane' ? 'figures planes' : 'volumes'}`, M, M + 30)
      for (const [i, shape] of list.slice(start, start + 6).entries()) {
        const x = M + (i % 2) * column, y = M + 70 + Math.floor(i / 2) * row
        ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 2; ctx.strokeRect(x + 6, y + 6, column - 12, row - 12)
        ctx.fillStyle = '#111827'; ctx.font = 'bold 28px system-ui, sans-serif'; ctx.fillText(shape.name, x + 24, y + 46)
        ctx.drawImage(await picture(shape, 360), x + (column - 360) / 2, y + 56)
        ctx.font = '22px system-ui, sans-serif'
        shape.formulas.flatMap((f) => wrap(ctx, f, column - 48)).forEach((text, k) => { ctx.fillStyle = '#111827'; ctx.fillText(text, x + 24, y + 338 + k * 30) })
      }
      pages.push(await png(canvas))
    }
  }
  return pages
}
