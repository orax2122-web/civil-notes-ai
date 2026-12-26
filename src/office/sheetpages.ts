/** Convertit un classeur en pages A4 paysage (comme une impression), à annoter puis exporter en PDF. */
import { drawChart } from './chart'
import { jpegOf, type RenderedPage } from './docx'
import { colName, splitRef, type Sheet } from './xlsx'

const W = 1123, H = 794, M = 40, ROW = 24, HEAD = 26, K = 2, MAX_PAGES = 60

export async function sheetPages(sheets: Sheet[], progress: (s: string) => void): Promise<RenderedPage[]> {
  const out: RenderedPage[] = []
  let cv!: HTMLCanvasElement, c!: CanvasRenderingContext2D, text: string[] = []
  const start = (title: string) => {
    cv = document.createElement('canvas'); cv.width = W * K; cv.height = H * K
    c = cv.getContext('2d')!
    c.scale(K, K); c.fillStyle = '#fff'; c.fillRect(0, 0, W, H)
    c.fillStyle = '#111827'; c.font = 'bold 14px system-ui'; c.textBaseline = 'middle'; c.fillText(title, M, M)
    text = [title]
  }
  const finish = async () => {
    if (out.length >= MAX_PAGES) throw new Error(`Classeur trop long pour une conversion (plus de ${MAX_PAGES} pages) : gardez le tableau modifiable.`)
    progress(`Conversion : page ${out.length + 1}`)
    out.push({ jpeg: await jpegOf(cv), width: (W * 25.4) / 96, height: (H * 25.4) / 96, text: text.join(' ') })
  }
  const shown = (s: Sheet, ref: string) => { const x = s.cells.get(ref); return x ? (x.v === '' && x.f ? '=' + x.f : x.v) : '' }

  for (const s of sheets) {
    const probe = document.createElement('canvas').getContext('2d')!
    probe.font = '13px system-ui'
    const widths = Array.from({ length: s.cols }, (_, i) => {
      let w = s.widths[i] ?? 60
      for (let r = 0; r < Math.min(s.rows, 200); r++) w = Math.max(w, probe.measureText(shown(s, colName(i) + (r + 1))).width + 12)
      return Math.min(w, W - 2 * M)
    })
    // Un tableau un peu trop large est réduit ; au-delà, les colonnes passent sur d'autres pages.
    const total = widths.reduce((a, b) => a + b, 0)
    const scale = Math.max(0.65, Math.min(1, (W - 2 * M) / (total || 1)))
    const groups: number[][] = [[]]
    let used = 0
    widths.forEach((w, i) => {
      if (used + w * scale > W - 2 * M + 0.5 && groups[groups.length - 1].length) { groups.push([]); used = 0 }
      groups[groups.length - 1].push(i); used += w * scale
    })
    const hidden = new Set<string>(), spans = new Map<string, { r: number; c: number }>()
    for (const m of s.merges) {
      const [a, b] = m.split(':').map(splitRef)
      spans.set(colName(a.c) + (a.r + 1), b)
      for (let r = a.r; r <= Math.min(b.r, s.rows); r++) for (let i = a.c; i <= Math.min(b.c, s.cols); i++) if (r !== a.r || i !== a.c) hidden.add(colName(i) + (r + 1))
    }
    const perPage = Math.floor((H - 2 * M - HEAD) / (ROW * scale))
    for (const group of s.rows ? groups : []) {
      for (let first = 0; first < s.rows; first += perPage) {
        start(s.name)
        let x = M
        for (const i of group) {
          const w = widths[i] * scale
          let y = M + HEAD
          for (let r = first; r < Math.min(first + perPage, s.rows); r++, y += ROW * scale) {
            const ref = colName(i) + (r + 1)
            if (hidden.has(ref)) continue
            const end = spans.get(ref)
            let bw = w, bh = ROW * scale
            if (end) {
              bw = group.filter((j) => j >= i && j <= end.c).reduce((a, j) => a + widths[j] * scale, 0)
              bh = (Math.min(end.r, first + perPage - 1, s.rows - 1) - r + 1) * ROW * scale
            }
            const cell = s.cells.get(ref), v = shown(s, ref)
            c.strokeStyle = '#c3ccd9'; c.lineWidth = 0.7; c.strokeRect(x, y, bw, bh)
            if (!v) continue
            text.push(v)
            c.save(); c.beginPath(); c.rect(x, y, bw, bh); c.clip()
            c.fillStyle = '#111827'; c.font = `${13 * scale}px system-ui`
            c.textAlign = cell?.num !== undefined ? 'right' : 'left'
            c.fillText(v, cell?.num !== undefined ? x + bw - 5 : x + 5, y + bh / 2)
            c.restore()
          }
          x += w
        }
        await finish()
      }
    }
    for (let i = 0; i < s.charts.length; i += 2) {
      start(`${s.name} – graphiques`)
      s.charts.slice(i, i + 2).forEach((chart, k) => { drawChart(c, chart, M + k * 525, 150, 515, 360); text.push(chart.title) })
      await finish()
    }
  }
  if (!out.length) throw new Error('Ce classeur est vide.')
  return out
}
