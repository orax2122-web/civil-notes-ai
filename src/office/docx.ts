import { renderAsync } from 'docx-preview'
import { toCanvas } from 'html-to-image'
import { loadOfficeFonts, officeFontCss } from './fonts'
import { materializeLists } from './lists'

export interface RenderedPage { jpeg: ArrayBuffer; width: number; height: number; text: string; notes?: string }

export const jpegOf = async (cv: HTMLCanvasElement) => {
  const b = await new Promise<Blob>((ok, fail) => cv.toBlob((x) => (x ? ok(x) : fail(new Error('image'))), 'image/jpeg', 0.9))
  return b.arrayBuffer()
}
const PX = 25.4 / 96

/** Répartit les blocs d'une section sur des pages à la hauteur du document. */
function paginate(section: HTMLElement): HTMLElement[] {
  const height = parseFloat(getComputedStyle(section).minHeight) || 1123
  const article = section.querySelector(':scope > article') as HTMLElement | null
  if (!article || section.offsetHeight <= height + 2) return [section]
  const pages: HTMLElement[] = []
  let body!: HTMLElement
  const start = () => {
    const page = section.cloneNode(false) as HTMLElement
    for (const child of Array.from(section.children)) {
      const copy = child.cloneNode(child !== article) as HTMLElement
      page.append(copy)
      if (child === article) body = copy
    }
    section.parentElement!.insertBefore(page, section)
    pages.push(page)
  }
  const overflow = () => pages[pages.length - 1].offsetHeight > height + 2
  start()
  for (const block of Array.from(article.children) as HTMLElement[]) {
    body.append(block)
    if (!overflow()) continue
    if (block.tagName === 'TABLE') { // un long tableau est coupé entre deux lignes
      const rows = Array.from(block.querySelectorAll<HTMLTableRowElement>(':scope > tbody > tr, :scope > tr'))
      block.remove()
      let table!: HTMLElement
      const newTable = () => { table = block.cloneNode(false) as HTMLElement; const cg = block.querySelector(':scope > colgroup'); if (cg) table.append(cg.cloneNode(true)); body.append(table) }
      newTable()
      for (const row of rows) {
        table.append(row)
        if (overflow() && table.querySelectorAll('tr').length > 1) { row.remove(); start(); newTable(); table.append(row) }
      }
    } else if (body.children.length > 1) { block.remove(); start(); body.append(block) }
  }
  section.remove()
  return pages
}

export async function renderDocx(data: ArrayBuffer, progress: (s: string) => void): Promise<RenderedPage[]> {
  const host = document.createElement('div')
  host.style.cssText = 'position:fixed;left:-20000px;top:0;background:#fff;color:#000;line-height:normal'
  document.body.append(host)
  try {
    await loadOfficeFonts()
    try {
      await renderAsync(data, host, undefined, { inWrapper: true, breakPages: true, useBase64URL: true, experimental: true })
    } catch {
      throw new Error('Ce fichier n’est pas un document Word .docx lisible.')
    }
    materializeLists(host)
    await document.fonts.ready
    const sections = Array.from(host.querySelectorAll<HTMLElement>('section.docx'))
    for (const s of sections) Object.assign(s.style, { boxShadow: 'none', margin: '0' })
    const pages = sections.flatMap(paginate)
    const out: RenderedPage[] = []
    for (const [i, page] of pages.entries()) {
      progress(`Mise en page : ${i + 1} / ${pages.length}`)
      const w = page.offsetWidth, h = page.offsetHeight
      const cv = await toCanvas(page, { pixelRatio: Math.min(2, 2400 / Math.max(w, h)), backgroundColor: '#ffffff', fontEmbedCSS: officeFontCss })
      out.push({ jpeg: await jpegOf(cv), width: w * PX, height: h * PX, text: page.innerText })
    }
    return out
  } finally {
    host.remove()
  }
}
