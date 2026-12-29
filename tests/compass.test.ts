import { describe, expect, it } from 'vitest'
import { arcPoints, compassPoints, grabCompass, openCompass, turned, MAX_RADIUS, MIN_RADIUS } from '../src/compass'
import { MM } from '../src/model'

describe('compas', () => {
  const pose = () => ({ x: 300, y: 300, r: 40 * MM, angle: 0 })

  it('trace des points tous à la même distance de la pointe, jusqu’au tour complet', () => {
    const pts = arcPoints(pose(), 0, 2 * Math.PI)
    for (const [x, y] of pts) expect(Math.hypot(x - 300, y - 300)).toBeCloseTo(40 * MM, 6)
    expect(pts.at(-1)![0]).toBeCloseTo(pts[0][0], 6)
    expect(pts.length).toBeGreaterThan(100)
  })

  it('reconnaît la partie touchée et laisse libre l’intérieur du cercle', () => {
    const c = pose(), p = compassPoints(c, 1)
    expect(grabCompass(c, p.lead, 1)).toBe('trace')
    expect(grabCompass(c, p.knob, 1)).toBe('open')
    expect(grabCompass(c, p.needle, 1)).toBe('move')
    expect(grabCompass(c, p.hinge, 1)).toBe('move')
    expect(grabCompass(c, [300 + 20 * MM, 300 + 10 * MM], 1)).toBeNull()
  })

  it('règle l’écartement au millimètre, dans ses limites', () => {
    const c = pose()
    openCompass(c, [300, 300 + 30.2 * MM + 46], 1)
    expect(c.r / MM).toBeCloseTo(30, 6)
    expect(c.angle).toBeCloseTo(Math.PI / 2, 6)
    openCompass(c, [300, 301], 1); expect(c.r).toBe(MIN_RADIUS)
    openCompass(c, [3000, 300], 1); expect(c.r).toBe(MAX_RADIUS)
  })

  it('suit la rotation par le plus court chemin', () => {
    expect(turned(3.1, -3.1)).toBeCloseTo(2 * Math.PI - 6.2, 6)
  })
})
