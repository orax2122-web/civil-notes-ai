import { describe, expect, it } from 'vitest'
import { clear, overlap, protractor, ruler, settle, square } from '../src/instruments'

describe('instruments qui ne se chevauchent pas', () => {
  const fixed = () => ruler({ x: 400, y: 400, angle: 0 })

  it('écarte un nouvel instrument posé sur un autre', () => {
    const r = fixed()
    for (const tool of [square({ x: 300, y: 500, angle: 0 }), protractor({ x: 400, y: 450, angle: 0 })]) {
      expect(overlap(tool, r)).not.toBeNull()
      clear(tool, [r])
      expect(overlap(tool, r)).toBeNull()
    }
  })

  it('bute contre le bord quand on pousse dessus', () => {
    const r = fixed(), s = square({ x: 300, y: 800, angle: 0 })
    settle(s, [r], { x: 300, y: 720, angle: 0 }, false) // le sommet (y − 300) entrerait dans la règle
    expect(overlap(s, r)).toBeNull()
    expect(s.pose.y).toBeGreaterThan(720)
  })

  it('aligne et colle deux bords presque parallèles', () => {
    const r = fixed(), other = ruler({ x: 420, y: 600, angle: 0 })
    settle(other, [r], { x: 420, y: 400 + 68 + 9, angle: 0.03 }, true)
    expect(other.pose.angle).toBeCloseTo(0, 6)
    expect(other.pose.y).toBeCloseTo(468, 1)
    expect(overlap(other, r)).toBeNull()
  })

  it('reste en place quand il n’y a pas de place', () => {
    const top = ruler({ x: 400, y: 332, angle: 0 }), bottom = ruler({ x: 400, y: 440, angle: 0 })
    const mid = ruler({ x: 400, y: 900, angle: 0 })
    settle(mid, [top, bottom], { x: 400, y: 386, angle: 0 }, false) // trou de 40 pour une règle de 68
    expect([top, bottom].some((o) => overlap(mid, o))).toBe(false)
  })
})
