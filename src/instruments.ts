/** Règle, équerre et rapporteur posés sur la feuille : on les déplace, on les tourne, on trace le long de leurs bords. */
import { rulerLocal, rulerWorld, RULER_HALF, type Ruler, type XY } from './geometry'
import { MM } from './model'

export type Kind = 'ruler' | 'square' | 'protractor'
export interface Instrument {
  kind: Kind
  pose: Ruler
  /** Zone qui déplace l'instrument, et poignée qui le fait tourner (repère de l'instrument). */
  body(u: number, v: number): boolean
  handle: XY
  /** Bord proche d'un point : renvoie la projection à appliquer au trait, à une demi-épaisseur à l'extérieur. */
  edge(u: number, v: number, half: number): ((u: number, v: number) => XY) | null
}

const NEAR = 18
export const SQUARE = 300
export const RADIUS = 210

export function ruler(pose: Ruler): Instrument {
  return {
    kind: 'ruler', pose, handle: [270, 0],
    body: (u, v) => Math.abs(u) <= 300 && Math.abs(v) < RULER_HALF - 8,
    edge: (u, v, half) => {
      if (Math.abs(u) > 310 || Math.abs(Math.abs(v) - RULER_HALF) >= NEAR) return null
      const at = Math.sign(v) * (RULER_HALF + half)
      return (x) => [x, at]
    },
  }
}

/** Équerre à 45° : angle droit à l'origine, côtés vers la droite et vers le haut. */
export function square(pose: Ruler): Instrument {
  const L = SQUARE, k = Math.SQRT1_2
  return {
    kind: 'square', pose, handle: [L * 0.3, -L * 0.3],
    body: (u, v) => u > 8 && -v > 8 && u - v < L - 12,
    edge: (u, v, half) => {
      const inSpan = (x: number) => x >= -10 && x <= L + 10
      const sides: [number, (x: number, y: number) => XY][] = [
        [inSpan(u) ? Math.abs(v) : Infinity, (x) => [x, half]],
        [inSpan(-v) ? Math.abs(u) : Infinity, (_, y) => [-half, y]],
        // Hypoténuse : u − v = L ; la normale extérieure est (1, −1)/√2.
        [u >= -10 && v <= 10 ? Math.abs(u - v - L) * k : Infinity, (x, y) => { const d = (x - y - L) * k - half; return [x - d * k, y + d * k] }],
      ]
      const [distance, project] = sides.reduce((a, b) => (b[0] < a[0] ? b : a))
      return distance < NEAR ? project : null
    },
  }
}

/** Rapporteur : demi-disque au-dessus de sa base, centre à l'origine. */
export function protractor(pose: Ruler): Instrument {
  const R = RADIUS
  return {
    kind: 'protractor', pose, handle: [0, -R * 0.35],
    body: (u, v) => v < -10 && Math.hypot(u, v) < R - 10,
    edge: (u, v, half) => {
      const radial = Math.hypot(u, v)
      const base = Math.abs(u) <= R + 10 ? Math.abs(v) : Infinity
      const arc = v <= 10 ? Math.abs(radial - R) : Infinity
      if (Math.min(base, arc) >= NEAR) return null
      if (base <= arc) return (x) => [x, half]
      return (x, y) => { const a = Math.atan2(Math.min(y, 0), x), r = R + half; return [r * Math.cos(a), r * Math.sin(a)] }
    },
  }
}

export const grab = (tool: Instrument, p: XY) => {
  const [u, v] = rulerLocal(tool.pose, p)
  const rotate = Math.hypot(u - tool.handle[0], v - tool.handle[1]) < 24
  return rotate || tool.body(u, v) ? { rotate } : null
}

export function snapper(tool: Instrument, p: XY, half: number): ((q: XY) => XY) | undefined {
  const project = tool.edge(...rulerLocal(tool.pose, p), half)
  return project ? (q) => rulerWorld(tool.pose, ...project(...rulerLocal(tool.pose, q))) : undefined
}

/** Tourne l'instrument pour que sa poignée suive le pointeur, avec un arrêt tous les 15°. */
export function turn(tool: Instrument, p: XY) {
  const raw = Math.atan2(p[1] - tool.pose.y, p[0] - tool.pose.x) - Math.atan2(tool.handle[1], tool.handle[0])
  const step = Math.PI / 12, near = Math.round(raw / step) * step
  tool.pose.angle = Math.abs(raw - near) < 0.035 ? near : raw
}

export function drawInstrument(c: CanvasRenderingContext2D, tool: Instrument) {
  const r = tool.pose
  c.save(); c.translate(r.x, r.y); c.rotate(r.angle)
  c.fillStyle = 'rgba(148,163,184,.35)'; c.strokeStyle = '#1e293b'; c.lineWidth = 0.8; c.font = '10px sans-serif'; c.textAlign = 'center'
  const line = (x1: number, y1: number, x2: number, y2: number) => { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke() }
  const ink = () => { c.fillStyle = '#1e293b' }
  /** Graduations en millimètres le long d'un bord, chiffrées en centimètres. */
  const scale = (length: number, place: (x: number, depth: number) => XY) => {
    for (let mm = 0; mm * MM <= length; mm++) {
      const x = mm * MM, l = mm % 10 === 0 ? 11 : mm % 5 === 0 ? 8 : 5
      line(...place(x, 0), ...place(x, l))
      if (mm % 10 === 0 && mm) c.fillText(String(mm / 10), ...place(x, 21))
    }
  }
  if (tool.kind === 'ruler') {
    c.fillRect(-300, -RULER_HALF, 600, RULER_HALF * 2); ink()
    for (let mm = -75; mm <= 75; mm++) {
      const x = mm * MM
      line(x, -RULER_HALF, x, -RULER_HALF + (mm % 10 === 0 ? 11 : mm % 5 === 0 ? 8 : 5))
      if (mm % 10 === 0) c.fillText(String((mm + 70) / 10), x, -RULER_HALF + 22)
    }
  } else if (tool.kind === 'square') {
    c.beginPath(); c.moveTo(0, 0); c.lineTo(SQUARE, 0); c.lineTo(0, -SQUARE); c.closePath(); c.fill(); c.stroke(); ink()
    scale(SQUARE - 30, (x, depth) => [x, -depth])
    scale(SQUARE - 30, (x, depth) => [depth, -x])
    c.strokeRect(0, -16, 16, 16)
    c.fillText('45°', SQUARE - 62, -26); c.fillText('45°', 30, -SQUARE + 70)
  } else {
    c.beginPath(); c.arc(0, 0, RADIUS, Math.PI, 0); c.closePath(); c.fill(); c.stroke(); ink()
    for (let deg = 0; deg <= 180; deg++) {
      const a = (-deg * Math.PI) / 180, long = deg % 10 === 0 ? 13 : deg % 5 === 0 ? 9 : 5
      const at = (radius: number): XY => [radius * Math.cos(a), radius * Math.sin(a)]
      line(...at(RADIUS), ...at(RADIUS - long))
      if (deg % 10 === 0) {
        c.fillText(String(deg), ...at(RADIUS - 24))
        if (deg > 0 && deg < 180) { c.globalAlpha = 0.55; c.fillText(String(180 - deg), ...at(RADIUS - 40)); c.globalAlpha = 1 }
      }
    }
    line(-16, 0, 16, 0); line(0, 6, 0, -16)
  }
  const [hx, hy] = tool.handle
  c.beginPath(); c.arc(hx, hy + (tool.kind === 'ruler' ? 8 : 0), 14, 0, 7); c.stroke()
  c.fillText('↻', hx, hy + (tool.kind === 'ruler' ? 12 : 4))
  const deg = ((Math.round((-r.angle * 180) / Math.PI) % 360) + 360) % 360
  c.fillText(`${tool.kind === 'ruler' ? deg % 180 : deg}°`, tool.kind === 'ruler' ? 0 : hx, tool.kind === 'ruler' ? 18 : hy + 30)
  c.restore()
}

// Deux instruments posés sur la feuille ne montent pas l'un sur l'autre : ils butent bord à bord.

/** Contour dans la feuille (toujours convexe), et le nombre de ses côtés droits, placés en premier. */
export function outline(tool: Instrument): { points: XY[]; straight: number[] } {
  let local: XY[], straight: number[]
  if (tool.kind === 'ruler') {
    local = [[-300, -RULER_HALF], [300, -RULER_HALF], [300, RULER_HALF], [-300, RULER_HALF]]; straight = [0, 1, 2, 3]
  } else if (tool.kind === 'square') {
    local = [[0, 0], [0, -SQUARE], [SQUARE, 0]]; straight = [0, 1, 2]
  } else {
    // L'arc, puis la base qui referme le contour : seule la base est un côté droit.
    local = Array.from({ length: 25 }, (_, i): XY => { const a = Math.PI + (i * Math.PI) / 24; return [RADIUS * Math.cos(a), RADIUS * Math.sin(a)] })
    straight = [24]
  }
  return { points: local.map(([u, v]) => rulerWorld(tool.pose, u, v)), straight }
}

/** Le plus petit déplacement qui sort `a` de `b`, ou `null` s'ils ne se chevauchent pas. */
export function overlap(a: Instrument, b: Instrument): XY | null {
  const A = outline(a).points, B = outline(b).points
  let best = Infinity, move: XY = [0, 0]
  for (const poly of [A, B]) {
    for (let i = 0; i < poly.length; i++) {
      const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % poly.length], length = Math.hypot(x2 - x1, y2 - y1)
      if (length < 1e-6) continue
      const nx = (y2 - y1) / length, ny = (x1 - x2) / length
      const on = (p: XY) => p[0] * nx + p[1] * ny
      const pa = A.map(on), pb = B.map(on)
      const forward = Math.max(...pb) - Math.min(...pa), back = Math.max(...pa) - Math.min(...pb)
      if (forward <= 0.01 || back <= 0.01) return null
      const depth = Math.min(forward, back)
      if (depth < best) { best = depth; const k = forward < back ? forward : -back; move = [nx * k, ny * k] }
    }
  }
  return move
}

/** Un bord droit presque contre un autre : l'instrument s'aligne dessus et vient le toucher. */
function magnet(tool: Instrument, others: Instrument[]) {
  const sides = (t: Instrument) => {
    const { points, straight } = outline(t)
    const cx = points.reduce((s, p) => s + p[0], 0) / points.length, cy = points.reduce((s, p) => s + p[1], 0) / points.length
    return straight.map((i) => {
      const p = points[i], q = points[(i + 1) % points.length], length = Math.hypot(q[0] - p[0], q[1] - p[1])
      let n: XY = [(q[1] - p[1]) / length, (p[0] - q[0]) / length]
      if ((p[0] - cx) * n[0] + (p[1] - cy) * n[1] < 0) n = [-n[0], -n[1]]
      return { p, q, n }
    })
  }
  for (const other of others) {
    for (const mine of sides(tool)) {
      for (const its of sides(other)) {
        // Écart d'angle entre les deux bords, qui doivent se faire face.
        const off = Math.atan2(mine.n[1] * its.n[0] - mine.n[0] * its.n[1], -(mine.n[0] * its.n[0] + mine.n[1] * its.n[1]))
        if (Math.abs(off) > 0.07) continue
        const mid: XY = [(mine.p[0] + mine.q[0]) / 2, (mine.p[1] + mine.q[1]) / 2]
        const gap = (mid[0] - its.p[0]) * its.n[0] + (mid[1] - its.p[1]) * its.n[1]
        if (gap < -4 || gap > 14) continue
        const along: XY = [-its.n[1], its.n[0]], at = (p: XY) => p[0] * along[0] + p[1] * along[1]
        if (Math.max(at(mine.p), at(mine.q)) < Math.min(at(its.p), at(its.q)) || Math.min(at(mine.p), at(mine.q)) > Math.max(at(its.p), at(its.q))) continue
        // Tourne autour du milieu du bord, puis rattrape l'écart.
        const c = Math.cos(off), s = Math.sin(off), dx = tool.pose.x - mid[0], dy = tool.pose.y - mid[1]
        tool.pose.x = mid[0] + dx * c - dy * s - gap * its.n[0]
        tool.pose.y = mid[1] + dx * s + dy * c - gap * its.n[1]
        tool.pose.angle += off
        return
      }
    }
  }
}

/** Pose l'instrument à l'endroit voulu, sans chevauchement. Sans place libre, il reste où il était. */
export function settle(tool: Instrument, others: Instrument[], wanted: Ruler, snap: boolean) {
  const before = { ...tool.pose }
  Object.assign(tool.pose, wanted)
  if (snap) magnet(tool, others)
  for (let pass = 0; pass < 8; pass++) {
    let touching = false
    for (const other of others) {
      const out = overlap(tool, other)
      if (out) { touching = true; tool.pose.x += out[0]; tool.pose.y += out[1] }
    }
    if (!touching) return
  }
  Object.assign(tool.pose, before)
}

/** À l'apparition d'un instrument : le descendre (ou le monter) jusqu'à une place libre. */
export function clear(tool: Instrument, others: Instrument[]) {
  const y = tool.pose.y
  for (let step = 0; step <= 1600; step += 10) {
    for (const dy of step ? [step, -step] : [0]) {
      tool.pose.y = y + dy
      if (!others.some((o) => overlap(tool, o))) return dy !== 0
    }
  }
  tool.pose.y = y
  return false
}
