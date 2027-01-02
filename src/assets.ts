import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import PdfWorker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker&inline'
import { getAsset, putAsset, type Asset } from './db'
import { uid } from './model'

let worker = false
function pdfEngine() {
  if (!worker) { pdfjs.GlobalWorkerOptions.workerPort = new PdfWorker(); worker = true }
  return pdfjs
}

const listeners = new Set<() => void>()
/** Prévient quand une photo ou une page PDF devient affichable. */
export const onAssetReady = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } }
const notify = () => listeners.forEach((f) => f())

export async function addAsset(name: string, type: string, data: ArrayBuffer): Promise<Asset> {
  const a = { id: uid(), name, type, data }
  await putAsset(a)
  return a
}

const images = new Map<string, HTMLImageElement | null>()
const imageLoads = new Map<string, Promise<void>>()
export function loadImage(id: string): Promise<void> {
  let p = imageLoads.get(id)
  if (!p) {
    images.set(id, null)
    imageLoads.set(id, (p = (async () => {
      const a = await getAsset(id)
      if (!a) return
      const img = new Image()
      img.src = URL.createObjectURL(new Blob([a.data], { type: a.type }))
      await img.decode()
      images.set(id, img)
      notify()
    })().catch(() => {})))
  }
  return p
}
export function imageFor(id: string) {
  if (!images.has(id)) void loadImage(id)
  return images.get(id) ?? null
}

type Doc = Awaited<ReturnType<typeof pdfjs.getDocument>['promise']>
const docs = new Map<string, Promise<Doc>>()

// pdf.js transfère le tampon à son « worker » : toujours lui donner une copie.
const openPdf = (data: ArrayBuffer) => pdfEngine().getDocument({ data: new Uint8Array(data.slice(0)), isEvalSupported: false }).promise

function pdfDoc(asset: string) {
  let d = docs.get(asset)
  if (!d) docs.set(asset, (d = getAsset(asset).then((a) => { if (!a) throw new Error('PDF introuvable'); return openPdf(a.data) })))
  return d
}

export async function renderPdfPage(asset: string, index: number, maxSide = 2400): Promise<HTMLCanvasElement> {
  const page = await (await pdfDoc(asset)).getPage(index + 1)
  const base = page.getViewport({ scale: 1 })
  const viewport = page.getViewport({ scale: Math.min(3, maxSide / Math.max(base.width, base.height)) })
  const cv = document.createElement('canvas')
  cv.width = Math.round(viewport.width); cv.height = Math.round(viewport.height)
  await page.render({ canvasContext: cv.getContext('2d')!, viewport }).promise
  return cv
}

// Seules les dernières pages affichées restent en mémoire.
const rendered = new Map<string, HTMLCanvasElement | null>()
export function pdfBackground(asset: string, index: number): HTMLCanvasElement | null {
  const key = `${asset}:${index}`
  // Une page revue passe en fin de file : ce sont les plus anciennes qu'on oublie.
  const kept = rendered.get(key)
  if (kept) { rendered.delete(key); rendered.set(key, kept) }
  if (!rendered.has(key)) {
    rendered.set(key, null)
    renderPdfPage(asset, index).then((cv) => {
      rendered.set(key, cv)
      for (const k of rendered.keys()) if (rendered.size > 6 && k !== key) rendered.delete(k)
      notify()
    }, () => {})
  }
  return rendered.get(key) ?? null
}

export interface ImportedPage { width: number; height: number; text: string }

/** Lit les dimensions et le texte de chaque page d'un PDF. */
export async function readPdf(data: ArrayBuffer): Promise<ImportedPage[]> {
  const doc = await openPdf(data)
  const pages: ImportedPage[] = []
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i)
    const v = page.getViewport({ scale: 1 }) // en points (1/72 pouce), rotation comprise
    const content = await page.getTextContent()
    const text = content.items.map((t) => ('str' in t ? t.str + (t.hasEOL ? '\n' : '') : '')).join('')
    pages.push({ width: (v.width * 25.4) / 72, height: (v.height * 25.4) / 72, text })
  }
  await doc.destroy()
  return pages
}

/** Réduit une photo (2000 px au plus) pour garder l'application fluide. */
export async function preparePhoto(file: Blob): Promise<{ data: ArrayBuffer; w: number; h: number }> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height))
  const cv = document.createElement('canvas')
  cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k)
  const c = cv.getContext('2d')!
  c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height)
  c.drawImage(bmp, 0, 0, cv.width, cv.height)
  const blob = await new Promise<Blob>((ok, fail) => cv.toBlob((b) => (b ? ok(b) : fail(new Error('image'))), 'image/jpeg', 0.9))
  return { data: await blob.arrayBuffer(), w: cv.width, h: cv.height }
}

/** Aperçu d'un PDF pas encore importé : une page, en image. */
export async function pdfPreview(data: ArrayBuffer, index: number, maxSide: number): Promise<string> {
  const doc = await openPdf(data)
  try {
    const page = await doc.getPage(index + 1), base = page.getViewport({ scale: 1 })
    const viewport = page.getViewport({ scale: maxSide / Math.max(base.width, base.height) })
    const cv = document.createElement('canvas')
    cv.width = Math.round(viewport.width); cv.height = Math.round(viewport.height)
    await page.render({ canvasContext: cv.getContext('2d')!, viewport }).promise
    return cv.toDataURL('image/jpeg', 0.85)
  } finally { void doc.destroy() }
}
