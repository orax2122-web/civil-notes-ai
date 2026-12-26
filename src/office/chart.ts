import { all, attr, kid, kids } from './ooxml'

export interface Series { name: string; cats: string[]; values: number[]; x?: number[] }
export interface Chart { type: 'bar' | 'barh' | 'line' | 'pie' | 'scatter'; title: string; series: Series[] }

/** Lit les valeurs mémorisées dans le graphique par Microsoft Office. */
export function parseChart(doc: Document): Chart | null {
  const plot = all(doc, 'plotArea')[0]
  const group = kids(plot).find((e) => e.localName.endsWith('Chart'))
  if (!group) return null
  const points = (el?: Element) => {
    const out: string[] = []
    for (const p of all(el, 'pt')) out[+attr(p, 'idx')!] = kid(p, 'v')?.textContent ?? ''
    return Array.from(out, (v) => v ?? '')
  }
  const series = kids(group, 'ser').map((s, i) => ({
    name: points(kid(s, 'tx'))[0] ?? `Série ${i + 1}`,
    cats: points(kid(s, 'cat')),
    values: points(kid(s, 'val') ?? kid(s, 'yVal')).map(Number),
    x: kid(s, 'xVal') ? points(kid(s, 'xVal')).map(Number) : undefined,
  }))
  const n = group.localName
  const type = /pie|doughnut/.test(n) ? 'pie' : /scatter/.test(n) ? 'scatter' : /bar/.test(n)
    ? (attr(kid(group, 'barDir'), 'val') === 'bar' ? 'barh' : 'bar') : 'line'
  const title = all(all(doc, 'title')[0], 't').map((t) => t.textContent).join('')
  return { type, title, series }
}

const PALETTE = ['#4472c4', '#ed7d31', '#a5a5a5', '#ffc000', '#5b9bd5', '#70ad47']

export function drawChart(c: CanvasRenderingContext2D, chart: Chart, x: number, y: number, w: number, h: number) {
  c.save()
  c.fillStyle = '#fff'; c.fillRect(x, y, w, h)
  const f = Math.max(9, Math.min(14, h / 22))
  c.font = `${f}px system-ui`; c.textBaseline = 'middle'
  c.fillStyle = '#111827'; c.textAlign = 'center'
  if (chart.title) c.fillText(chart.title, x + w / 2, y + f, w)
  const top = y + (chart.title ? f * 2.4 : f), left = x + f * 4, right = x + w - f, bottom = y + h - f * 4
  const s = chart.series
  if (chart.type === 'pie') {
    const v = s[0]?.values.map((n) => Math.max(0, n || 0)) ?? [], sum = v.reduce((a, b) => a + b, 0) || 1
    const r = Math.min(w * 0.3, (y + h - top) / 2 - f), cx = x + w * 0.38, cy = top + r
    let a = -Math.PI / 2
    c.textAlign = 'left'
    v.forEach((n, i) => {
      const b = a + (n / sum) * Math.PI * 2
      c.fillStyle = PALETTE[i % 6]; c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, r, a, b); c.fill(); a = b
      const ly = top + i * f * 1.6
      c.fillRect(x + w * 0.72, ly - f / 2, f, f)
      c.fillStyle = '#111827'; c.fillText(`${s[0].cats[i] ?? i + 1} : ${Math.round((n / sum) * 100)} %`, x + w * 0.72 + f * 1.5, ly, w * 0.26)
    })
    c.restore(); return
  }
  const values = s.flatMap((q) => q.values).filter(Number.isFinite)
  const min = Math.min(0, ...values), max = Math.max(0, ...values) || 1
  const horizontal = chart.type === 'barh'
  const scale = (v: number) => (v - min) / (max - min || 1)
  c.strokeStyle = '#d1d5db'; c.fillStyle = '#4b5563'; c.lineWidth = 1
  for (let i = 0; i <= 4; i++) {
    const v = min + ((max - min) * i) / 4, label = String(+v.toPrecision(3))
    c.beginPath()
    if (horizontal) { const px = left + scale(v) * (right - left); c.moveTo(px, top); c.lineTo(px, bottom); c.textAlign = 'center'; c.fillText(label, px, bottom + f) }
    else { const py = bottom - scale(v) * (bottom - top); c.moveTo(left, py); c.lineTo(right, py); c.textAlign = 'right'; c.fillText(label, left - 4, py) }
    c.stroke()
  }
  const n = Math.max(...s.map((q) => q.values.length), 1)
  const cats = s[0]?.cats.length ? s[0].cats : Array.from({ length: n }, (_, i) => String(i + 1))
  const xs = s.flatMap((q) => q.x ?? []), xmin = Math.min(...xs), xmax = Math.max(...xs)
  s.forEach((q, k) => {
    c.fillStyle = c.strokeStyle = PALETTE[k % 6]; c.lineWidth = 2
    if (chart.type === 'bar' || horizontal) {
      const slot = (horizontal ? bottom - top : right - left) / n, bw = (slot * 0.7) / s.length
      q.values.forEach((v, i) => {
        const at = i * slot + slot * 0.15 + k * bw, len = scale(v) - scale(0)
        if (horizontal) c.fillRect(left + scale(0) * (right - left), top + at, len * (right - left), bw)
        else c.fillRect(left + at, bottom - scale(0) * (bottom - top), bw, -len * (bottom - top))
      })
    } else {
      c.beginPath()
      q.values.forEach((v, i) => {
        const px = chart.type === 'scatter' && q.x ? left + ((q.x[i] - xmin) / (xmax - xmin || 1)) * (right - left) : left + ((i + 0.5) * (right - left)) / n
        const py = bottom - scale(v) * (bottom - top)
        i ? c.lineTo(px, py) : c.moveTo(px, py)
      })
      c.stroke()
    }
    c.textAlign = 'left'
    const lx = left + (k * (right - left)) / s.length
    c.fillRect(lx, y + h - f * 1.4, f, f)
    c.fillStyle = '#111827'; c.fillText(q.name, lx + f * 1.4, y + h - f * 0.9, (right - left) / s.length - f * 2)
  })
  c.fillStyle = '#4b5563'; c.textAlign = 'center'
  if (chart.type === 'scatter' && xs.length) {
    for (let i = 0; i <= 4; i++) c.fillText(String(+(xmin + ((xmax - xmin) * i) / 4).toPrecision(3)), left + ((right - left) * i) / 4, bottom + f)
  } else cats.slice(0, n).forEach((t, i) => {
    if (i % Math.ceil(n / 12)) return
    if (horizontal) { c.textAlign = 'right'; c.fillText(t, left - 4, top + ((i + 0.5) * (bottom - top)) / n, f * 3.6) }
    else c.fillText(t, left + ((i + 0.5) * (right - left)) / n, bottom + f, (right - left) / Math.min(n, 12))
  })
  c.restore()
}
