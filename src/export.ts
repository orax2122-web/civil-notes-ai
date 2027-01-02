import { BlendMode, PDFDocument, PDFHexString, PDFName, degrees } from 'pdf-lib'
import { imageFor, loadImage, renderPdfPage } from './assets'
import { getAsset } from './db'
import { MM, type Element, type Page } from './model'
import { drawBackground, drawElement, drawElements, drawPaper, isHighlight } from './render'

const PT = 72 / 25.4

function canvas(page: Page, k: number) {
  const cv = document.createElement('canvas')
  cv.width = Math.round(page.paper.width * MM * k); cv.height = Math.round(page.paper.height * MM * k)
  const c = cv.getContext('2d')!
  c.scale(k, k)
  return { cv, c }
}

const bytes = async (cv: HTMLCanvasElement, type: string) => {
  const b = await new Promise<Blob>((ok, fail) => cv.toBlob((x) => (x ? ok(x) : fail(new Error('image'))), type, 0.92))
  return new Uint8Array(await b.arrayBuffer())
}

const preload = (page: Page) => Promise.all([page.bg?.asset, ...page.elements.map((e) => (e.type === 'image' ? e.asset : undefined))].flatMap((id) => (id ? [loadImage(id)] : [])))

/** Page entière en image : fond (papier ou PDF) et annotations. */
export async function renderPage(page: Page, k = 2) {
  await preload(page)
  const { cv, c } = canvas(page, k)
  drawPaper(c, page.paper)
  const bg = page.bg && imageFor(page.bg.asset)
  if (bg) drawBackground(c, page, bg, page.bg!.width * MM, page.bg!.height * MM)
  if (page.pdf) drawBackground(c, page, await renderPdfPage(page.pdf.asset, page.pdf.index, Math.min(2400, Math.max(200, cv.width, cv.height))), page.paper.width * MM, page.paper.height * MM)
  drawElements(c, page.elements)
  return cv
}

/** Zone d'une page (en unités du canevas), limitée à la feuille ; sans zone : la page entière. */
export async function capture(page: Page, area?: { x: number; y: number; w: number; h: number }) {
  const k = 2, full = await renderPage(page, k)
  if (!area) return full
  const x = Math.max(0, area.x * k), y = Math.max(0, area.y * k)
  const w = Math.min(full.width, (area.x + area.w) * k) - x, h = Math.min(full.height, (area.y + area.h) * k) - y
  if (w < 2 || h < 2) return null
  const cv = document.createElement('canvas')
  cv.width = Math.round(w); cv.height = Math.round(h)
  cv.getContext('2d')!.drawImage(full, x, y, w, h, 0, 0, cv.width, cv.height)
  return cv
}

export const pngBytes = async (page: Page) => bytes(await renderPage(page), 'image/png')

/**
 * PDF d'un ensemble de pages. Les pages issues d'un PDF sont recopiées telles quelles (texte conservé),
 * les annotations sont ajoutées par-dessus et les commentaires deviennent de vraies notes PDF.
 */
export async function exportPdf(pages: Page[]): Promise<Uint8Array> {
  const out = await PDFDocument.create()
  const sources = new Map<string, PDFDocument | null>()
  for (const page of pages) {
    let src: PDFDocument | null = null
    if (page.pdf) {
      if (!sources.has(page.pdf.asset)) {
        const a = await getAsset(page.pdf.asset)
        // Un PDF protégé ne peut pas être recopié : ses pages sont alors exportées en image.
        sources.set(page.pdf.asset, a ? await PDFDocument.load(a.data).catch(() => null) : null)
      }
      src = sources.get(page.pdf.asset)!
    }
    const comments = page.elements.filter((e): e is Extract<Element, { type: 'comment' }> => e.type === 'comment')
    let target
    const layerOrder = async (paint: (els: Element[], blendMode: BlendMode) => Promise<void>) => {
      const ink = page.elements.filter((e) => e.type !== 'comment')
      await paint(ink.filter((e) => e.type === 'image'), BlendMode.Normal)
      await paint(ink.filter(isHighlight), BlendMode.Multiply)
      await paint(ink.filter((e) => e.type !== 'image' && !isHighlight(e)), BlendMode.Normal)
    }
    const original = page.pdf && src ? src.getPage(page.pdf.index) : null
    if (page.frame && original?.node.Contents()) {
      // Page changée d'orientation : l'original est replacé sur la nouvelle feuille, son texte est conservé.
      const f = page.frame, W = page.paper.width * PT, H = page.paper.height * PT, unit = PT / MM
      const box = original.getCropBox()
      const embedded = await out.embedPage(original, { left: box.x, bottom: box.y, right: box.x + box.width, top: box.y + box.height })
      target = out.addPage([W, H])
      await preload(page)
      const turn = (((original.getRotation().angle + f.turn) % 360) + 360) % 360
      const X = f.x * unit, Y = H - (f.y + f.h) * unit, fw = f.w * unit, fh = f.h * unit
      const [x, y] = turn === 90 ? [X, Y + fh] : turn === 180 ? [X + fw, Y + fh] : turn === 270 ? [X + fw, Y] : [X, Y]
      target.drawPage(embedded, { x, y, width: turn % 180 ? fh : fw, height: turn % 180 ? fw : fh, rotate: degrees(-turn) })
      await layerOrder(async (els, blendMode) => {
        if (!els.length) return
        const { cv, c } = canvas(page, 2.5)
        for (const e of els) drawElement(c, e)
        target!.drawImage(await out.embedPng(await bytes(cv, 'image/png')), { x: 0, y: 0, width: W, height: H, blendMode })
      })
    } else if (page.pdf && src && !page.frame) {
      const [copy] = await out.copyPages(src, [page.pdf.index])
      target = out.addPage(copy)
      await preload(page)
      const box = target.getCropBox()
      const turn = ((target.getRotation().angle % 360) + 360) % 360
      const vw = turn % 180 ? box.height : box.width, vh = turn % 180 ? box.width : box.height
      // Place une image « telle que vue » sur une page éventuellement pivotée.
      const at = turn === 90 ? { x: box.x + box.width, y: box.y } : turn === 180 ? { x: box.x + box.width, y: box.y + box.height }
        : turn === 270 ? { x: box.x, y: box.y + box.height } : { x: box.x, y: box.y }
      const layer = async (els: Element[], blendMode: BlendMode) => {
        if (!els.length) return
        const { cv, c } = canvas(page, 2.5)
        for (const e of els) drawElement(c, e)
        target!.drawImage(await out.embedPng(await bytes(cv, 'image/png')), { ...at, width: vw, height: vh, rotate: degrees(turn), blendMode })
      }
      await layerOrder(layer)
    } else {
      target = out.addPage([page.paper.width * PT, page.paper.height * PT])
      const cv = await renderPage({ ...page, elements: page.elements.filter((e) => e.type !== 'comment') })
      target.drawImage(await out.embedJpg(await bytes(cv, 'image/jpeg')), { x: 0, y: 0, width: page.paper.width * PT, height: page.paper.height * PT })
    }
    for (const e of comments) {
      const box = target.getCropBox()
      const turn = ((target.getRotation().angle % 360) + 360) % 360
      const u = e.x / (page.paper.width * MM), v = e.y / (page.paper.height * MM) // position vue, 0 à 1
      const [fx, fy] = turn === 90 ? [v, u] : turn === 180 ? [1 - u, v] : turn === 270 ? [1 - v, 1 - u] : [u, 1 - v]
      const x = box.x + fx * box.width, y = box.y + fy * box.height
      target.node.addAnnot(out.context.register(out.context.obj({
        Type: 'Annot', Subtype: 'Text', Rect: [x, y - 20, x + 20, y], Contents: PDFHexString.fromText(e.text), Name: PDFName.of('Comment'),
      })))
    }
  }
  return out.save()
}
