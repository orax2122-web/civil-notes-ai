import { loadOfficeFonts } from './fonts'
import { Package, all, attr, kid, kids, rel } from './ooxml'
import { drawChart, parseChart } from './chart'
import { jpegOf, type RenderedPage } from './docx'

const EMU = 9525 // unités par pixel à 96 dpi
type Box = { x: number; y: number; w: number; h: number; rot: number; fh: boolean; fv: boolean }
type Theme = { colors: Record<string, string>; map: Record<string, string>; major: string; minor: string }
type Part = { path: string; doc: Document; rels: Awaited<ReturnType<Package['rels']>> }

function color(el: Element | undefined, t: Theme, fallback?: string): string | undefined {
  const c = kids(el).find((e) => /Clr$/.test(e.localName))
  if (!c) return fallback
  let hex = attr(c, 'val')
  if (c.localName === 'sysClr') hex = attr(c, 'lastClr') ?? '000000'
  if (c.localName === 'schemeClr') hex = hex === 'phClr' ? undefined : t.colors[t.map[hex!] ?? hex!]
  if (c.localName === 'prstClr') return hex
  if (!hex) return fallback
  let rgb = [0, 2, 4].map((i) => parseInt(hex!.slice(i, i + 2), 16))
  const mod = +(attr(kid(c, 'lumMod'), 'val') ?? 100000) / 1e5, off = +(attr(kid(c, 'lumOff'), 'val') ?? 0) / 1e5
  const tint = kid(c, 'tint') ? +attr(kid(c, 'tint'), 'val')! / 1e5 : 1
  rgb = rgb.map((v) => Math.max(0, Math.min(255, Math.round((v * mod + 255 * off) * tint + 255 * (1 - tint)))))
  const alpha = +(attr(kid(c, 'alpha'), 'val') ?? 100000) / 1e5
  return `rgba(${rgb.join(',')},${alpha})`
}

const fillOf = (pr: Element | undefined, t: Theme) => {
  if (kid(pr, 'noFill')) return null
  if (kid(pr, 'solidFill')) return color(kid(pr, 'solidFill'), t)
  if (kid(pr, 'gradFill')) return color(all(kid(pr, 'gradFill'), 'gs')[0], t)
  return undefined
}

function boxOf(xfrm: Element | undefined): Box | undefined {
  const off = kid(xfrm, 'off'), ext = kid(xfrm, 'ext')
  if (!off || !ext) return
  return {
    x: +attr(off, 'x')! / EMU, y: +attr(off, 'y')! / EMU, w: +attr(ext, 'cx')! / EMU, h: +attr(ext, 'cy')! / EMU,
    rot: +(attr(xfrm!, 'rot') ?? 0) / 60000, fh: attr(xfrm!, 'flipH') === '1', fv: attr(xfrm!, 'flipV') === '1',
  }
}

const phOf = (sp: Element) => { const nv = kids(sp).find((e) => e.localName.startsWith('nv')); return kid(nv, 'nvPr', 'ph') }
/** Zone réservée correspondante dans la disposition ou le masque. */
function inherited(ph: Element, part: Part | undefined) {
  if (!part) return
  const type = attr(ph, 'type') ?? 'body', idx = attr(ph, 'idx')
  const list = all(part.doc, 'sp').filter((s) => phOf(s))
  const norm = (t: string) => (t === 'ctrTitle' ? 'title' : t === 'subTitle' || t === 'obj' ? 'body' : t)
  return list.find((s) => idx !== undefined && attr(phOf(s), 'idx') === idx) ?? list.find((s) => norm(attr(phOf(s), 'type') ?? 'body') === norm(type))
}

interface Ctx { c: CanvasRenderingContext2D; pkg: Package; theme: Theme; layout?: Part; master?: Part; text: string[]; number: number }

async function image(pkg: Package, path: string) {
  const data = await pkg.zip.file(path)?.async('blob')
  const ext = path.split('.').pop()!.toLowerCase()
  if (!data) return null
  const type = ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml', webp: 'image/webp' } as Record<string, string>)[ext]
  if (!type) return null // EMF/WMF : non pris en charge par le navigateur
  return createImageBitmap(new Blob([data], { type })).catch(() => null)
}

/** Dessine le texte d'une forme, avec retour à la ligne. */
function drawText(x: Ctx, body: Element, box: Box, styles: (Element | undefined)[], fallback: string, measure = false) {
  const { c, theme } = x
  const bodyPr = kid(body, 'bodyPr')
  const ins = (n: string, d: number) => +(attr(bodyPr, n) ?? d) / EMU
  const left = box.x + ins('lIns', 91440), top = box.y + ins('tIns', 45720)
  const width = box.w - ins('lIns', 91440) - ins('rIns', 91440)
  const shrink = +(attr(kid(bodyPr, 'normAutofit'), 'fontScale') ?? 100000) / 1e5
  type Run = { text: string; font: string; fill: string; size: number; w: number; under: boolean }
  const lines: { runs: Run[]; h: number; x: number; align: string; gap: number; bullet?: Run }[] = []
  let counter = 0
  for (const p of kids(body, 'p')) {
    const pPr = kid(p, 'pPr'), level = +(attr(pPr, 'lvl') ?? 0)
    // Propriétés héritées : paragraphe, puis styles de la forme, de la disposition et du masque.
    const chain = [pPr, ...styles.map((s) => kid(s, `lvl${level + 1}pPr`))].filter(Boolean) as Element[]
    const prop = (n: string) => chain.map((e) => attr(e, n)).find((v) => v !== undefined)
    const sub = (n: string) => chain.map((e) => kid(e, n)).find(Boolean)
    const rprs = chain.map((e) => kid(e, 'defRPr')).filter(Boolean) as Element[]
    const align = prop('algn') ?? 'l'
    const marL = +(prop('marL') ?? 0) / EMU, indent = +(prop('indent') ?? 0) / EMU
    const run = (r: Element | undefined, text: string): Run => {
      const own = [r && kid(r, 'rPr'), ...rprs].filter(Boolean) as Element[]
      const a = (n: string) => own.map((e) => attr(e, n)).find((v) => v !== undefined)
      const size = (+(a('sz') ?? 1800) / 100) * (96 / 72) * shrink
      const face = own.map((e) => attr(kid(e, 'latin'), 'typeface')).find(Boolean) ?? ''
      const family = face.startsWith('+mj') ? theme.major : face.startsWith('+mn') || !face ? theme.minor : face
      const fill = own.map((e) => color(kid(e, 'solidFill'), theme)).find(Boolean) ?? fallback
      const font = `${a('i') === '1' ? 'italic ' : ''}${a('b') === '1' ? 'bold ' : ''}${size}px "${family}", system-ui, sans-serif`
      c.font = font
      return { text, font, fill, size, w: c.measureText(text).width, under: (a('u') ?? 'none') !== 'none' }
    }
    const words: (Run | null)[] = []
    for (const r of kids(p)) {
      if (r.localName === 'br') words.push(null)
      if (r.localName !== 'r' && r.localName !== 'fld') continue
      const t = attr(r, 'type') === 'slidenum' ? String(x.number) : kid(r, 't')?.textContent ?? ''
      for (const piece of t.split(/(?<=\s)/)) if (piece) words.push(run(r, piece))
    }
    const plain = words.map((w) => w?.text ?? ' ').join('')
    if (plain.trim() && !measure) x.text.push(plain)
    const size = words.find(Boolean)?.size ?? run(undefined, '').size
    let bullet: Run | undefined
    if (plain.trim() && !sub('buNone') && (sub('buChar') || sub('buAutoNum'))) {
      const mark = sub('buAutoNum') ? `${++counter}.` : attr(sub('buChar'), 'char')!
      bullet = { ...run(undefined, mark), size }
      bullet.font = `${size}px system-ui`
      if (words[0]) bullet.fill = words.find(Boolean)!.fill
    }
    const before = +(attr(kid(sub('spcBef'), 'spcPts'), 'val') ?? 0) / 75
    let line: Run[] = [], used = 0, first = true
    const flush = () => {
      const h = Math.max(size, ...line.map((r) => r.size)) * 1.2
      lines.push({ runs: line, h, x: marL + (first && !bullet ? indent : 0), align, gap: first ? before : 0, bullet: first ? bullet : undefined })
      if (first && bullet) lines[lines.length - 1].bullet = { ...bullet, w: marL + indent }
      line = []; used = 0; first = false
    }
    for (const w of words) {
      if (!w) { flush(); continue }
      if (used + w.w > width - marL && line.length && attr(bodyPr, 'wrap') !== 'none') flush()
      line.push(w); used += w.w
    }
    flush()
  }
  const total = lines.reduce((s, l) => s + l.h + l.gap, 0)
  if (measure) return total + ins('tIns', 45720) + ins('bIns', 45720)
  const anchor = attr(bodyPr, 'anchor') ?? attr(kid(styles[1]?.parentElement ?? undefined, 'bodyPr'), 'anchor')
  let y = anchor === 'ctr' ? box.y + (box.h - total) / 2 : anchor === 'b' ? box.y + box.h - total - ins('bIns', 45720) : top
  c.textBaseline = 'alphabetic'; c.textAlign = 'left'
  for (const l of lines) {
    y += l.gap
    const w = l.runs.reduce((s, r) => s + r.w, 0)
    let px = l.align === 'ctr' ? left + (width - w) / 2 : l.align === 'r' ? left + width - w : left + l.x
    if (l.bullet) { c.font = l.bullet.font; c.fillStyle = l.bullet.fill; c.fillText(l.bullet.text, left + l.bullet.w, y + l.h * 0.8) }
    for (const r of l.runs) {
      c.font = r.font; c.fillStyle = r.fill; c.fillText(r.text, px, y + l.h * 0.8)
      if (r.under) c.fillRect(px, y + l.h * 0.88, r.w, Math.max(1, r.size / 16))
      px += r.w
    }
    y += l.h
  }
}

function place(c: CanvasRenderingContext2D, b: Box, draw: () => void) {
  c.save()
  c.translate(b.x + b.w / 2, b.y + b.h / 2)
  c.rotate((b.rot * Math.PI) / 180)
  c.scale(b.fh ? -1 : 1, b.fv ? -1 : 1)
  c.translate(-b.x - b.w / 2, -b.y - b.h / 2)
  draw()
  c.restore()
}

function geometry(c: CanvasRenderingContext2D, kind: string, b: Box) {
  const { x, y, w, h } = b
  c.beginPath()
  const poly = (...p: number[]) => { for (let i = 0; i < p.length; i += 2) i ? c.lineTo(x + p[i] * w, y + p[i + 1] * h) : c.moveTo(x + p[i] * w, y + p[i + 1] * h); c.closePath() }
  if (kind === 'ellipse') c.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2)
  else if (kind === 'roundRect') c.roundRect(x, y, w, h, Math.min(w, h) * 0.16)
  else if (kind === 'triangle') poly(0.5, 0, 1, 1, 0, 1)
  else if (kind === 'rtTriangle') poly(0, 0, 1, 1, 0, 1)
  else if (kind === 'diamond') poly(0.5, 0, 1, 0.5, 0.5, 1, 0, 0.5)
  else if (kind === 'rightArrow') poly(0, 0.25, 0.65, 0.25, 0.65, 0, 1, 0.5, 0.65, 1, 0.65, 0.75, 0, 0.75)
  else if (kind === 'leftArrow') poly(1, 0.25, 0.35, 0.25, 0.35, 0, 0, 0.5, 0.35, 1, 0.35, 0.75, 1, 0.75)
  else if (kind === 'downArrow') poly(0.25, 0, 0.75, 0, 0.75, 0.6, 1, 0.6, 0.5, 1, 0, 0.6, 0.25, 0.6)
  else if (/line|Connector/.test(kind)) { c.moveTo(x, y); c.lineTo(x + w, y + h) }
  else c.rect(x, y, w, h)
}

async function drawTree(x: Ctx, tree: Element | undefined, part: Part, placeholders: boolean) {
  const { c, theme } = x
  for (let node of kids(tree)) {
    if (node.localName === 'AlternateContent') node = kids(kid(node, 'Fallback'))[0] ?? node
    const ph = phOf(node)
    if (ph && !placeholders) continue
    const spPr = kid(node, 'spPr') ?? kid(node, 'grpSpPr')
    const fromLayout = ph && inherited(ph, x.layout), fromMaster = ph && inherited(ph, x.master)
    const xfrm = kid(spPr, 'xfrm') ?? kid(node, 'xfrm')
    const box = boxOf(xfrm) ?? boxOf(kid(fromLayout, 'spPr', 'xfrm')) ?? boxOf(kid(fromMaster, 'spPr', 'xfrm'))
    if (node.localName === 'grpSp') {
      const ch = kid(xfrm, 'chOff'), ce = kid(xfrm, 'chExt')
      c.save()
      if (box && ch && ce) {
        c.translate(box.x, box.y)
        c.scale(box.w / (+attr(ce, 'cx')! / EMU || 1), box.h / (+attr(ce, 'cy')! / EMU || 1))
        c.translate(-+attr(ch, 'x')! / EMU, -+attr(ch, 'y')! / EMU)
      }
      await drawTree(x, node, part, placeholders)
      c.restore()
      continue
    }
    if (!box) continue
    if (node.localName === 'pic') {
      const target = part.rels.get(rel(all(node, 'blip')[0], 'embed') ?? '')
      const img = target && (await image(x.pkg, target.path))
      place(c, box, () => {
        if (img) {
          const s = all(node, 'srcRect')[0]
          const k = (n: string) => +(attr(s, n) ?? 0) / 1e5
          c.drawImage(img, k('l') * img.width, k('t') * img.height, (1 - k('l') - k('r')) * img.width, (1 - k('t') - k('b')) * img.height, box.x, box.y, box.w, box.h)
        } else { c.strokeStyle = '#999'; c.strokeRect(box.x, box.y, box.w, box.h) }
      })
    } else if (node.localName === 'graphicFrame') {
      const table = all(node, 'tbl')[0], chartRef = all(node, 'chart')[0]
      if (table) {
        const widths = all(table, 'gridCol').map((g) => +attr(g, 'w')! / EMU)
        let y = box.y
        for (const [r, row] of kids(table, 'tr').entries()) {
          // La hauteur enregistrée est un minimum (souvent 0) : le contenu décide.
          const h = Math.max(+attr(row, 'h')! / EMU, ...kids(row, 'tc').map((cell, i) => {
            const body = kid(cell, 'txBody')
            const w = widths.slice(i, i + +(attr(cell, 'gridSpan') ?? 1)).reduce((a, b) => a + b, 0)
            return body ? drawText(x, body, { x: 0, y: 0, w, h: 0, rot: 0, fh: false, fv: false }, [], '#111111', true) ?? 0 : 0
          }))
          let px = box.x
          for (const [i, cell] of kids(row, 'tc').entries()) {
            const span = +(attr(cell, 'gridSpan') ?? 1)
            const w = widths.slice(i, i + span).reduce((a, b) => a + b, 0)
            if (attr(cell, 'hMerge') !== '1') {
              const fill = fillOf(kid(cell, 'tcPr'), theme) ?? (r === 0 ? '#dbe5f4' : '#ffffff')
              c.fillStyle = fill; c.fillRect(px, y, w, h)
              c.strokeStyle = '#8796ad'; c.lineWidth = 1; c.strokeRect(px, y, w, h)
              const body = kid(cell, 'txBody')
              if (body) drawText(x, body, { x: px, y, w, h, rot: 0, fh: false, fv: false }, [], '#111111')
            }
            px += widths[i] ?? 0
          }
          y += h
        }
      } else if (chartRef) {
        const target = part.rels.get(rel(chartRef)!)
        const chart = target && parseChart(await x.pkg.xml(target.path))
        if (chart) { drawChart(c, chart, box.x, box.y, box.w, box.h); x.text.push(chart.title) }
      }
    } else {
      const style = kid(node, 'style')
      const kind = attr(kid(spPr, 'prstGeom'), 'prst') ?? (node.localName === 'cxnSp' ? 'line' : 'rect')
      let fill = fillOf(spPr, theme)
      if (fill === undefined) fill = color(kid(style, 'fillRef'), theme) && attr(kid(style, 'fillRef'), 'idx') !== '0' ? color(kid(style, 'fillRef'), theme) : null
      const ln = kid(spPr, 'ln')
      let stroke = fillOf(ln, theme)
      if (stroke === undefined) stroke = attr(kid(style, 'lnRef'), 'idx') && attr(kid(style, 'lnRef'), 'idx') !== '0' ? color(kid(style, 'lnRef'), theme) : null
      place(c, box, () => {
        geometry(c, kind, box)
        if (fill && !/line|Connector/.test(kind)) { c.fillStyle = fill; c.fill() }
        if (stroke) { c.strokeStyle = stroke; c.lineWidth = Math.max(1, +(attr(ln, 'w') ?? 9525) / EMU); c.stroke() }
      })
      const body = kid(node, 'txBody')
      if (body) {
        const type = ph ? attr(ph, 'type') ?? 'body' : ''
        const tx = all(x.master?.doc, 'txStyles')[0]
        const masterStyle = kid(tx, /title/i.test(type) ? 'titleStyle' : ph ? 'bodyStyle' : 'otherStyle')
        const styles = [kid(body, 'lstStyle'), kid(fromLayout, 'txBody', 'lstStyle'), kid(fromMaster, 'txBody', 'lstStyle'), masterStyle]
        drawText(x, body, box, styles, color(kid(style, 'fontRef'), theme) ?? color({ children: [] } as any, theme) ?? `#${theme.colors[theme.map.tx1 ?? 'dk1'] ?? '000000'}`)
      }
    }
  }
}

export async function renderPptx(data: ArrayBuffer, progress: (s: string) => void): Promise<RenderedPage[]> {
  await loadOfficeFonts()
  const pkg = await Package.open(data)
  const pres = await pkg.xml('ppt/presentation.xml')
  const size = all(pres, 'sldSz')[0]
  if (!size) throw new Error('Ce fichier n’est pas une présentation .pptx lisible.')
  const W = +attr(size, 'cx')! / EMU, H = +attr(size, 'cy')! / EMU
  const presRels = await pkg.rels('ppt/presentation.xml')
  const part = async (path: string): Promise<Part> => ({ path, doc: await pkg.xml(path), rels: await pkg.rels(path) })
  const related = async (p: Part | undefined, type: string) => {
    const r = [...(p?.rels.values() ?? [])].find((r) => r.type === type)
    return r ? part(r.path) : undefined
  }
  const out: RenderedPage[] = []
  const ids = all(pres, 'sldId')
  for (const [i, id] of ids.entries()) {
    progress(`Diapositive ${i + 1} / ${ids.length}`)
    const slide = await part(presRels.get(rel(id)!)!.path)
    const layout = await related(slide, 'slideLayout'), master = await related(layout, 'slideMaster')
    const themeDoc = (await related(master, 'theme'))?.doc
    const map = all(master?.doc, 'clrMap')[0]
    const theme: Theme = {
      colors: Object.fromEntries(kids(all(themeDoc, 'clrScheme')[0]).map((e) => [e.localName, attr(kids(e)[0], 'val') === 'windowText' ? '000000' : attr(kids(e)[0], 'lastClr') ?? attr(kids(e)[0], 'val')!])),
      map: Object.fromEntries(Array.from(map?.attributes ?? []).map((a) => [a.name, a.value])),
      major: attr(kid(all(themeDoc, 'majorFont')[0], 'latin'), 'typeface') ?? 'Calibri',
      minor: attr(kid(all(themeDoc, 'minorFont')[0], 'latin'), 'typeface') ?? 'Calibri',
    }
    const k = Math.min(3, 2000 / W)
    const cv = document.createElement('canvas')
    cv.width = Math.round(W * k); cv.height = Math.round(H * k)
    const c = cv.getContext('2d')!
    c.scale(k, k)
    c.fillStyle = '#fff'; c.fillRect(0, 0, W, H)
    // Arrière-plan : la diapositive, sinon la disposition, sinon le masque.
    for (const p of [slide, layout, master]) {
      const bg = kid(p?.doc.documentElement, 'cSld', 'bg')
      if (!bg) continue
      const pr = kid(bg, 'bgPr')
      const blip = all(pr, 'blip')[0]
      const img = blip && p!.rels.get(rel(blip, 'embed')!) && (await image(pkg, p!.rels.get(rel(blip, 'embed')!)!.path))
      if (img) c.drawImage(img, 0, 0, W, H)
      else { const f = fillOf(pr, theme) ?? color(kid(bg, 'bgRef'), theme); if (f) { c.fillStyle = f; c.fillRect(0, 0, W, H) } }
      break
    }
    const x: Ctx = { c, pkg, theme, layout, master, text: [], number: i + 1 }
    const tree = (p?: Part) => kid(p?.doc.documentElement, 'cSld', 'spTree')
    if (attr(slide.doc.documentElement, 'showMasterSp') !== '0' && master) await drawTree(x, tree(master), master, false)
    if (layout) await drawTree(x, tree(layout), layout, false)
    x.text = []
    await drawTree(x, tree(slide), slide, true)
    const notes = await related(slide, 'notesSlide')
    const said = notes ? all(notes.doc, 'sp').filter((s) => attr(phOf(s), 'type') === 'body').flatMap((s) => all(s, 'p')).map((p) => all(p, 't').map((t) => t.textContent).join('')).join('\n').trim() : ''
    out.push({ jpeg: await jpegOf(cv), width: (W * 25.4) / 96, height: (H * 25.4) / 96, text: x.text.join('\n'), notes: said })
  }
  return out
}
