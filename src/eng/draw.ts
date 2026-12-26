import { fmt, type Beam, type Solution } from './math'
import type { Rect, Section, Truss } from './structures'

function canvas(w: number, h: number) {
  const cv = document.createElement('canvas')
  cv.width = w * 2; cv.height = h * 2
  const c = cv.getContext('2d')!
  c.scale(2, 2); c.fillStyle = '#fff'; c.fillRect(0, 0, w, h)
  c.font = '12px system-ui'; c.textBaseline = 'middle'
  return { cv, c }
}
function arrow(c: CanvasRenderingContext2D, x: number, y1: number, y2: number) {
  const d = Math.sign(y2 - y1) || 1
  c.beginPath(); c.moveTo(x, y1); c.lineTo(x, y2); c.lineTo(x - 4, y2 - 7 * d); c.moveTo(x, y2); c.lineTo(x + 4, y2 - 7 * d); c.stroke()
}

/** Schéma, effort tranchant, moment (tracé côté fibre tendue) et flèche. */
export function beamDiagram(beam: Beam, s: Pick<Solution, 'points' | 'deflection'>, supports?: { x: number; fixed: boolean }[]) {
  const W = 640, left = 56, right = 600, H = s.deflection ? 680 : 530
  const { cv, c } = canvas(W, H)
  const X = (x: number) => left + (x / beam.L) * (right - left)
  c.lineWidth = 3; c.strokeStyle = c.fillStyle = '#111827'
  c.beginPath(); c.moveTo(X(0), 90); c.lineTo(X(beam.L), 90); c.stroke()
  c.lineWidth = 1.5
  if (supports) {
    supports.forEach((sp, i) => {
      const x = X(sp.x)
      c.beginPath()
      if (sp.fixed) {
        const side = sp.x > beam.L / 2 ? 1 : -1
        c.moveTo(x, 62); c.lineTo(x, 118)
        for (let y = 66; y <= 118; y += 9) { c.moveTo(x, y); c.lineTo(x + 10 * side, y - 8) }
      } else { c.moveTo(x, 92); c.lineTo(x - 11, 110); c.lineTo(x + 11, 110); c.closePath() }
      c.stroke()
      c.textAlign = 'center'; c.fillText(String.fromCharCode(65 + i), x, 128)
    })
  } else if (beam.type === 'simple') {
    for (const [x, roller] of [[X(0), false], [X(beam.L), true]] as const) {
      c.beginPath(); c.moveTo(x, 92); c.lineTo(x - 11, 110); c.lineTo(x + 11, 110); c.closePath(); c.stroke()
      if (roller) for (const dx of [-6, 6]) { c.beginPath(); c.arc(x + dx, 114, 3.5, 0, 7); c.stroke() }
    }
  } else {
    c.beginPath(); c.moveTo(X(0), 62); c.lineTo(X(0), 118)
    for (let y = 66; y <= 118; y += 9) { c.moveTo(X(0), y); c.lineTo(X(0) - 10, y - 8) }
    c.stroke()
  }
  c.textAlign = 'center'
  if (!supports) { c.fillText('A', X(0), 126); if (beam.type === 'simple') c.fillText('B', X(beam.L), 126) }
  c.fillText(`L = ${fmt(beam.L)} m`, (left + right) / 2, supports ? 144 : 126)
  c.strokeStyle = c.fillStyle = '#1d4ed8'
  beam.loads.forEach((l, i) => {
    if (l.kind === 'point') {
      arrow(c, X(l.a), l.value >= 0 ? 30 : 86, l.value >= 0 ? 86 : 30)
      c.fillText(`${fmt(Math.abs(l.value))} kN`, X(l.a), 20 + (i % 2) * 2)
    } else if (l.kind === 'uniform') {
      for (let x = X(l.a); x <= X(l.b) + 0.5; x += Math.max(14, (X(l.b) - X(l.a)) / Math.round((X(l.b) - X(l.a)) / 18 || 1))) arrow(c, x, l.value >= 0 ? 58 : 86, l.value >= 0 ? 86 : 58)
      c.beginPath(); c.moveTo(X(l.a), 58); c.lineTo(X(l.b), 58); c.stroke()
      c.fillText(`${fmt(Math.abs(l.value))} kN/m`, (X(l.a) + X(l.b)) / 2, 46)
    } else {
      c.beginPath(); c.arc(X(l.a), 90, 17, -2.4, 0.8); c.stroke()
      c.fillText(`${l.value >= 0 ? '↺' : '↻'} ${fmt(Math.abs(l.value))} kN·m`, X(l.a), 36)
    }
  })

  const diagram = (title: string, values: number[], y: number, color: string, down: boolean, unit: string) => {
    const max = Math.max(...values.map(Math.abs)) || 1, k = 52 / max, sign = down ? 1 : -1
    c.fillStyle = '#111827'; c.textAlign = 'left'; c.fillText(title, left, y - 76)
    c.beginPath(); c.moveTo(X(0), y)
    values.forEach((v, i) => c.lineTo(X(s.points[i].x), y + sign * v * k))
    c.lineTo(X(beam.L), y); c.closePath()
    c.fillStyle = color + '33'; c.fill(); c.strokeStyle = color; c.lineWidth = 1.6; c.stroke()
    c.strokeStyle = '#6b7280'; c.lineWidth = 1; c.beginPath(); c.moveTo(X(0), y); c.lineTo(X(beam.L), y); c.stroke()
    // Valeurs aux extrémités et aux maximums.
    const pick = new Set([0, values.length - 1, values.indexOf(Math.max(...values)), values.indexOf(Math.min(...values))])
    c.fillStyle = '#111827'; c.textAlign = 'center'
    for (const i of pick) if (Math.abs(values[i]) > max * 0.02) {
      c.fillText(`${fmt(values[i], 3)} ${unit}`, Math.min(right - 10, Math.max(left + 20, X(s.points[i].x))), y + sign * values[i] * k + (sign * values[i] > 0 ? 9 : -9))
    }
  }
  diagram('Effort tranchant V (kN)', s.points.map((p) => p.V), 232, '#dc2626', false, '')
  diagram('Moment fléchissant M (kN·m), tracé côté fibre tendue', s.points.map((p) => p.M), 400, '#15803d', true, '')
  if (s.deflection) diagram('Flèche (mm)', s.deflection.map((d) => d * 1000), 570, '#7c3aed', false, '')
  return cv
}

const COLORS = ['#1d4ed8', '#dc2626', '#15803d']
const nice = (span: number) => { const p = 10 ** Math.floor(Math.log10(span / 6)); return [1, 2, 5, 10].map((m) => m * p).find((s) => span / s <= 8)! }

export function graph(fs: { label: string; f: (x: number) => number }[], xMin: number, xMax: number, yMin?: number, yMax?: number) {
  if (!(xMax > xMin)) throw new Error('x max doit être supérieur à x min.')
  const W = 640, H = 440, m = 40
  const samples = fs.map(({ f }) => Array.from({ length: 1201 }, (_, i) => f(xMin + ((xMax - xMin) * i) / 1200)))
  if (yMin === undefined || yMax === undefined) {
    const all = samples.flat().filter(Number.isFinite).sort((a, b) => a - b)
    if (!all.length) throw new Error('La fonction n’est pas définie sur cet intervalle.')
    // Les valeurs extrêmes d'une asymptote ne doivent pas écraser la courbe.
    let lo = all[Math.floor(all.length * 0.02)], hi = all[Math.ceil(all.length * 0.98) - 1]
    if (all[all.length - 1] - all[0] < (hi - lo) * 3) { lo = all[0]; hi = all[all.length - 1] }
    const pad = (hi - lo) * 0.08 || 1
    yMin ??= lo - pad; yMax ??= hi + pad
  }
  if (!(yMax > yMin)) throw new Error('y max doit être supérieur à y min.')
  const { cv, c } = canvas(W, H)
  const X = (x: number) => m + ((x - xMin) / (xMax - xMin)) * (W - 2 * m)
  const Y = (y: number) => H - m - ((y - yMin!) / (yMax! - yMin!)) * (H - 2 * m)
  const ax = Math.min(Math.max(0, xMin), xMax), ay = Math.min(Math.max(0, yMin), yMax)
  for (const [step, lo, hi, vertical] of [[nice(xMax - xMin), xMin, xMax, true], [nice(yMax - yMin), yMin, yMax, false]] as const) {
    for (let v = Math.ceil(lo / step) * step; v <= hi + step / 1e6; v += step) {
      c.strokeStyle = '#e5e7eb'; c.lineWidth = 1; c.beginPath()
      if (vertical) { c.moveTo(X(v), m); c.lineTo(X(v), H - m) } else { c.moveTo(m, Y(v)); c.lineTo(W - m, Y(v)) }
      c.stroke()
      c.fillStyle = '#4b5563'; c.textAlign = vertical ? 'center' : 'right'
      if (vertical) c.fillText(fmt(v, 6), X(v), Y(ay) + 11)
      else if (Math.abs(v - ay) > step / 2) c.fillText(fmt(v, 6), X(ax) - 5, Y(v))
    }
  }
  c.strokeStyle = '#111827'; c.lineWidth = 1.4
  c.beginPath(); c.moveTo(m, Y(ay)); c.lineTo(W - m, Y(ay)); c.moveTo(X(ax), H - m); c.lineTo(X(ax), m); c.stroke()
  c.fillStyle = '#111827'; c.textAlign = 'left'; c.fillText('x', W - m + 6, Y(ay)); c.fillText('y', X(ax) + 6, m - 8)
  c.save(); c.beginPath(); c.rect(m, m, W - 2 * m, H - 2 * m); c.clip()
  samples.forEach((values, k) => {
    c.strokeStyle = COLORS[k % 3]; c.lineWidth = 2; c.beginPath()
    let previous = NaN
    values.forEach((y, i) => {
      // Trait interrompu hors domaine et au passage d'une asymptote.
      const jump = !Number.isFinite(previous) || Math.abs(y - previous) > (yMax! - yMin!) * 1.5
      if (Number.isFinite(y)) jump ? c.moveTo(X(xMin + ((xMax - xMin) * i) / 1200), Y(y)) : c.lineTo(X(xMin + ((xMax - xMin) * i) / 1200), Y(y))
      previous = y
    })
    c.stroke()
  })
  c.restore()
  fs.forEach((q, k) => { c.fillStyle = COLORS[k % 3]; c.textAlign = 'left'; c.fillText(`y = ${q.label}`, m + (k * (W - 2 * m)) / fs.length, H - 12, (W - 2 * m) / fs.length - 8) })
  return cv
}

/** Section à l'échelle avec son centre de gravité. */
export function sectionDrawing(rects: Rect[] | null, s: Section, round?: Record<string, number>) {
  const W = 420, H = 320, m = 44
  const { cv, c } = canvas(W, H)
  const solid = rects?.filter((r) => !r.hole)
  const x0 = solid ? Math.min(...solid.map((r) => r.x)) : 0, x1 = solid ? Math.max(...solid.map((r) => r.x + r.b)) : round!.D
  const y0 = solid ? Math.min(...solid.map((r) => r.y)) : 0, y1 = solid ? Math.max(...solid.map((r) => r.y + r.h)) : round!.D
  const k = Math.min((W - 2 * m) / (x1 - x0), (H - 2 * m) / (y1 - y0))
  const X = (x: number) => W / 2 + (x - (x0 + x1) / 2) * k, Y = (y: number) => H / 2 - (y - (y0 + y1) / 2) * k
  c.lineWidth = 1.5; c.strokeStyle = '#1e3a8a'
  if (rects) {
    for (const r of rects) {
      c.fillStyle = r.hole ? '#fff' : '#bfdbfe'
      c.fillRect(X(r.x), Y(r.y + r.h), r.b * k, r.h * k); c.strokeRect(X(r.x), Y(r.y + r.h), r.b * k, r.h * k)
    }
  } else {
    const R = (round!.D / 2) * k, inner = round!.t ? R - round!.t * k : 0
    c.fillStyle = '#bfdbfe'; c.beginPath(); c.arc(X(s.xg), Y(s.yg), R, 0, 7); c.fill(); c.stroke()
    if (inner > 0) { c.fillStyle = '#fff'; c.beginPath(); c.arc(X(s.xg), Y(s.yg), inner, 0, 7); c.fill(); c.stroke() }
  }
  c.strokeStyle = '#dc2626'; c.setLineDash([6, 4]); c.lineWidth = 1
  c.beginPath(); c.moveTo(m / 2, Y(s.yg)); c.lineTo(W - m / 2, Y(s.yg)); c.moveTo(X(s.xg), m / 2); c.lineTo(X(s.xg), H - m / 2); c.stroke()
  c.setLineDash([]); c.fillStyle = '#dc2626'; c.beginPath(); c.arc(X(s.xg), Y(s.yg), 3.5, 0, 7); c.fill()
  c.textAlign = 'left'; c.fillText('G', X(s.xg) + 6, Y(s.yg) - 8); c.fillText('x', W - m / 2 + 4, Y(s.yg)); c.fillText('y', X(s.xg) + 5, m / 2 - 6)
  return cv
}

export function trussDrawing(t: Truss, r: { forces: number[] }) {
  const W = 640, H = 420, m = 70
  const { cv, c } = canvas(W, H)
  const xs = t.nodes.map((p) => p[0]), ys = t.nodes.map((p) => p[1])
  const k = Math.min((W - 2 * m) / (Math.max(...xs) - Math.min(...xs) || 1), (H - 2 * m) / (Math.max(...ys) - Math.min(...ys) || 1))
  const X = (x: number) => W / 2 + (x - (Math.min(...xs) + Math.max(...xs)) / 2) * k
  const Y = (y: number) => H / 2 - (y - (Math.min(...ys) + Math.max(...ys)) / 2) * k
  const color = (v: number) => (v > 0 ? '#1d4ed8' : v < 0 ? '#dc2626' : '#6b7280')
  t.bars.forEach(([i, j], b) => {
    c.strokeStyle = color(r.forces[b]); c.lineWidth = 3
    c.beginPath(); c.moveTo(X(t.nodes[i][0]), Y(t.nodes[i][1])); c.lineTo(X(t.nodes[j][0]), Y(t.nodes[j][1])); c.stroke()
  })
  c.textAlign = 'center'
  t.bars.forEach(([i, j], b) => {
    const x = (X(t.nodes[i][0]) + X(t.nodes[j][0])) / 2, y = (Y(t.nodes[i][1]) + Y(t.nodes[j][1])) / 2, label = fmt(r.forces[b], 3)
    const w = c.measureText(label).width + 8
    c.fillStyle = '#fff'; c.fillRect(x - w / 2, y - 9, w, 18)
    c.fillStyle = color(r.forces[b]); c.fillText(label, x, y)
  })
  c.lineWidth = 1.5; c.strokeStyle = c.fillStyle = '#111827'
  for (const s of t.supports) {
    const x = X(t.nodes[s.node][0]), y = Y(t.nodes[s.node][1])
    c.beginPath()
    if (s.x && !s.y) { c.moveTo(x, y); c.lineTo(x - 14, y - 9); c.lineTo(x - 14, y + 9) }
    else { c.moveTo(x, y); c.lineTo(x - 9, y + 14); c.lineTo(x + 9, y + 14) }
    c.closePath(); c.stroke()
    if (s.y && !s.x) for (const dx of [-5, 5]) { c.beginPath(); c.arc(x + dx, y + 18, 3.5, 0, 7); c.stroke() }
  }
  c.strokeStyle = c.fillStyle = '#15803d'
  for (const l of t.loads) {
    const x = X(t.nodes[l.node][0]), y = Y(t.nodes[l.node][1]), size = Math.hypot(l.fx, l.fy)
    if (!size) continue
    const ux = l.fx / size, uy = l.fy / size
    c.lineWidth = 2; c.beginPath(); c.moveTo(x - ux * 46, y - uy * 46); c.lineTo(x - ux * 6, y - uy * 6)
    for (const side of [0.5, -0.5]) { c.moveTo(x - ux * 6, y - uy * 6); c.lineTo(x - ux * 6 - 9 * (ux * Math.cos(side) - uy * Math.sin(side)), y - uy * 6 - 9 * (uy * Math.cos(side) + ux * Math.sin(side))) }
    c.stroke(); c.fillText(`${fmt(size, 3)} kN`, x - ux * 56, y - uy * 56)
  }
  t.nodes.forEach(([x, y], i) => {
    c.fillStyle = '#111827'; c.beginPath(); c.arc(X(x), Y(y), 4, 0, 7); c.fill()
    c.fillText(String(i + 1), X(x) + 12, Y(y) - 10)
  })
  c.textAlign = 'left'; c.fillStyle = '#1d4ed8'; c.fillText('traction (+)', 12, H - 14); c.fillStyle = '#dc2626'; c.fillText('compression (−)', 110, H - 14)
  return cv
}
