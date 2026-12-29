/**
 * Compas posé sur la feuille : la pointe se déplace, l'écartement se règle par la molette du bout,
 * et la mine trace un arc quand on la fait tourner. Il peut se poser sur la règle pour prendre une mesure.
 */
import { MM, type Pt } from './model'

export interface CompassPose { x: number; y: number; r: number; angle: number }
export type CompassPart = 'trace' | 'open' | 'move'

export const MIN_RADIUS = 10 * MM, MAX_RADIUS = 200 * MM

type XY = [number, number]
const at = (c: CompassPose, along: number, across = 0): XY => {
  const cos = Math.cos(c.angle), sin = Math.sin(c.angle)
  return [c.x + along * cos - across * sin, c.y + along * sin + across * cos]
}

/** La pointe, la mine, la molette d'écartement (au-delà de la mine) et la charnière. `s` est le zoom. */
export const compassPoints = (c: CompassPose, s: number) => ({
  needle: at(c, 0), lead: at(c, c.r), knob: at(c, c.r + 46 / s), hinge: at(c, c.r / 2, -Math.max(60, c.r * 0.55)),
})

/** Quelle partie est touchée ? Les zones gardent la même taille à l'écran quel que soit le zoom. */
export function grabCompass(c: CompassPose, p: XY, s: number): CompassPart | null {
  const points = compassPoints(c, s), near = (q: XY) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= 22 / s
  return near(points.lead) ? 'trace' : near(points.knob) ? 'open' : near(points.needle) || near(points.hinge) ? 'move' : null
}

/** Écartement voulu quand la molette est amenée en `p`, au millimètre près. */
export function openCompass(c: CompassPose, p: XY, s: number) {
  const r = Math.hypot(p[0] - c.x, p[1] - c.y) - 46 / s
  c.r = Math.min(MAX_RADIUS, Math.max(MIN_RADIUS, Math.round(r / MM) * MM))
  c.angle = Math.atan2(p[1] - c.y, p[0] - c.x)
}

/** Angle parcouru entre deux directions, par le plus court chemin. */
export const turned = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from))

/** Points de l'arc commencé à l'angle `from`, sur `sweep` radians (au plus un tour). */
export function arcPoints(c: CompassPose, from: number, sweep: number): Pt[] {
  const steps = Math.max(1, Math.ceil((Math.abs(sweep) * c.r) / 4))
  return Array.from({ length: steps + 1 }, (_, i): Pt => {
    const a = from + (sweep * i) / steps
    return [c.x + c.r * Math.cos(a), c.y + c.r * Math.sin(a), 0.5]
  })
}

export function drawCompass(ctx: CanvasRenderingContext2D, c: CompassPose, s: number) {
  const { needle, lead, knob, hinge } = compassPoints(c, s)
  const line = (a: XY, b: XY, width: number, color: string) => { ctx.strokeStyle = color; ctx.lineWidth = width / s; ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke() }
  const disc = (q: XY, radius: number, fill: string, label = '') => {
    ctx.beginPath(); ctx.arc(q[0], q[1], radius / s, 0, 7); ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 1 / s; ctx.stroke()
    if (label) { ctx.fillStyle = '#1e293b'; ctx.fillText(label, q[0], q[1]) }
  }
  ctx.save()
  ctx.lineCap = 'round'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  // Cercle que la mine peut tracer.
  ctx.setLineDash([4 / s, 6 / s]); ctx.strokeStyle = 'rgba(30,41,59,.35)'; ctx.lineWidth = 1 / s
  ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, 7); ctx.stroke(); ctx.setLineDash([])
  line(needle, hinge, 7, '#64748b'); line(hinge, lead, 7, '#64748b'); line(lead, knob, 2, '#64748b')
  ctx.font = `${13 / s}px sans-serif`
  disc(hinge, 13, '#cbd5e1', '✥')
  disc(needle, 10, 'rgba(255,255,255,.7)', '+')
  disc(lead, 14, '#ffffff', '✎')
  disc(knob, 16, '#cbd5e1', '↔')
  ctx.font = `bold ${14 / s}px sans-serif`; ctx.fillStyle = '#1e293b'
  ctx.fillText(`R = ${(c.r / MM / 10).toFixed(1).replace('.', ',')} cm`, hinge[0], hinge[1] - 26 / s)
  ctx.restore()
}
