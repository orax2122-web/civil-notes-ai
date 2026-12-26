import { describe, expect, it } from 'vitest'
import { recognize, type XY } from '../src/geometry'

const wobble = (i: number) => 2.5 * Math.sin(i * 1.7) + 1.5 * Math.sin(i * 0.43)
/** Arc d'ellipse tremblé ; le stylet immobile ajoute des points entassés à la fin. */
const oval = (rx: number, ry: number, from: number, sweep: number, tilt = 0) => {
  const pts = Array.from({ length: 90 }, (_, i) => {
    const t = from + (sweep * i) / 89, x = (rx + wobble(i)) * Math.cos(t), y = (ry + wobble(i)) * Math.sin(t)
    return [300 + x * Math.cos(tilt) - y * Math.sin(tilt), 300 + x * Math.sin(tilt) + y * Math.cos(tilt)] as XY
  })
  return [...pts, ...Array<XY>(60).fill(pts[89])]
}
const fn = (f: (x: number) => number) => Array.from({ length: 80 }, (_, i) => [i * 4, f(i * 4) + wobble(i) / 2] as XY)

describe('cercles et ellipses à main levée', () => {
  for (const deg of [0, 30, 45, 135, 250]) {
    it(`cercle commencé à ${deg}°`, () => expect(recognize(oval(90, 90, (deg * Math.PI) / 180, 6.28))?.kind).toBe('ellipse'))
    it(`cercle non fermé, ${deg}°`, () => expect(recognize(oval(90, 90, (deg * Math.PI) / 180, 5.6))?.kind).toBe('ellipse'))
    it(`cercle dépassé, ${deg}°`, () => expect(recognize(oval(90, 90, (deg * Math.PI) / 180, 7))?.kind).toBe('ellipse'))
  }
  it('cercle : rayons égaux', () => {
    const [a, b] = recognize(oval(95, 87, 1, 6.28))!.pts
    expect(b[0] - a[0]).toBeCloseTo(b[1] - a[1])
  })
  it('ellipse allongée', () => expect(recognize(oval(150, 60, 1, 6.28))?.kind).toBe('ellipse'))
  it('ellipse inclinée', () => expect(recognize(oval(150, 60, 1, 6.28, 0.7))?.kind).toBe('curve'))
})

describe('courbes ouvertes', () => {
  it('arc de cercle', () => expect(recognize(oval(120, 120, 3.14, 3.14))?.kind).toBe('curve'))
  it('parabole (moment fléchissant)', () => expect(recognize(fn((x) => -((x - 160) ** 2) / 160))?.kind).toBe('curve'))
  it('sinusoïde', () => expect(recognize(fn((x) => 50 * Math.sin(x / 50)))?.kind).toBe('curve'))
  it('lisse réellement et garde les extrémités', () => {
    const raw = fn((x) => -((x - 160) ** 2) / 160), r = recognize(raw)!
    for (const [x, y] of r.pts) expect(Math.abs(y + (x - 160) ** 2 / 160)).toBeLessThan(4)
    expect(r.pts[0][0]).toBeCloseTo(raw[0][0], -1)
  })
})

describe('tracés relevés sur la tablette', () => {
  const run = (f: (t: number) => XY, n = 160) => Array.from({ length: n }, (_, i) => {
    const [x, y] = f(i / (n - 1))
    return [x + wobble(i) / 2, y + wobble(i + 7) / 2] as XY
  })
  const hook = (p: XY[]): XY[] => {
    const [x, y] = p[p.length - 1]
    return [...p, [x - 3, y + 3], [x - 8, y + 6], [x - 6, y + 2], [x - 2, y + 4]]
  }
  it('courbe à plusieurs vagues', () => expect(recognize(run((t) => [400 * t, 60 * Math.sin(t * 16)]))?.kind).toBe('curve'))
  it('boucle en 8', () => expect(recognize(run((t) => [40 * Math.sin(t * 12.566), 110 * Math.sin(t * 6.283)]))?.kind).toBe('curve'))
  it('cercle avec crochet à la fermeture', () => expect(recognize(hook(oval(70, 70, 3.1, 6.28)))?.kind).toBe('ellipse'))
  it('courbe avec crochet au bout', () => {
    const r = recognize(hook(run((t) => [300 * t, -80 * Math.sin(t * 3.14)])))!
    expect(r.kind).toBe('curve')
    expect(r.pts[r.pts.length - 1][0]).toBeGreaterThan(285)
  })
  it('écriture anguleuse toujours intacte', () => {
    const zig: XY[] = []
    for (let i = 0; i <= 80; i++) zig.push([i * 2, (i % 20 < 10 ? i % 10 : 10 - (i % 10)) * 6])
    expect(recognize(zig)).toBeNull()
  })
})
