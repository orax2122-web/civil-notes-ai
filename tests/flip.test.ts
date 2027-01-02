import { describe, expect, it } from 'vitest'
import { flipDirection } from '../src/flip'

const fit = { left: 100, top: 20, right: 700, bottom: 880, width: 800, height: 900 }
const zoomed = { left: -300, top: -500, right: 1100, bottom: 1500, width: 800, height: 900 }

describe('tourner la page', () => {
  it('un petit glissement suffit quand la page est entière', () => {
    expect(flipDirection({ ...fit, dx: 0, dy: -80 })).toBe(1)
    expect(flipDirection({ ...fit, dx: 0, dy: 80 })).toBe(-1)
    expect(flipDirection({ ...fit, dx: -80, dy: 10 })).toBe(1)
    expect(flipDirection({ ...fit, dx: 80, dy: -10 })).toBe(-1)
    expect(flipDirection({ ...fit, dx: 0, dy: -30 })).toBe(0)
  })
  it('ne tourne pas quand on se déplace dans une page agrandie', () => {
    expect(flipDirection({ ...zoomed, dx: 0, dy: -200 })).toBe(0)
    expect(flipDirection({ ...zoomed, dx: -200, dy: 0 })).toBe(0)
    expect(flipDirection({ ...zoomed, bottom: 900, dx: 0, dy: -80 })).toBe(1)
  })
})
