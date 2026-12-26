import { describe, expect, it } from 'vitest'
import { beamReport, compile, convert, parseNumber, solveBeam } from '../src/eng/math'

describe('poutres : formules classiques', () => {
  it('deux appuis, charge uniforme', () => {
    const s = solveBeam({ type: 'simple', L: 6, E: 210, I: 8356, loads: [{ kind: 'uniform', value: 10, a: 0, b: 6 }] })
    expect(s.RA).toBeCloseTo(30); expect(s.RB).toBeCloseTo(30)
    expect(s.Mmax.M).toBeCloseTo(45, 4); expect(s.Mmax.x).toBeCloseTo(3, 4)
    const EI = 210 * 8356 * 0.01
    expect(s.fmax!.value).toBeCloseTo((-5 * 10 * 6 ** 4) / (384 * EI), 5)
  })
  it('console, force en bout', () => {
    const s = solveBeam({ type: 'cantilever', L: 2, E: 210, I: 1000, loads: [{ kind: 'point', value: 5, a: 2 }] })
    expect(s.RA).toBeCloseTo(5); expect(s.MA).toBeCloseTo(10); expect(s.Mmax.M).toBeCloseTo(-10, 4)
    expect(s.fmax!.value).toBeCloseTo((-5 * 8) / (3 * 2100), 6)
  })
  it('force excentrée', () => {
    const s = solveBeam({ type: 'simple', L: 5, loads: [{ kind: 'point', value: 20, a: 2 }] })
    expect(s.RA).toBeCloseTo(12); expect(s.RB).toBeCloseTo(8); expect(s.Mmax.M).toBeCloseTo(24, 4)
    expect(s.deflection).toBeUndefined()
    expect(beamReport({ type: 'simple', L: 5, loads: [{ kind: 'point', value: 20, a: 2 }] }, s)).toContain('non calculée')
  })
  it('couple appliqué : équilibre et moment nul aux appuis', () => {
    const s = solveBeam({ type: 'simple', L: 4, loads: [{ kind: 'moment', value: 8, a: 2 }] })
    expect(s.RB).toBeCloseTo(-2); expect(s.RA).toBeCloseTo(2)
    expect(s.points[0].M).toBeCloseTo(0); expect(s.points.at(-1)!.M).toBeCloseTo(0)
  })
  it('refuse les données insuffisantes ou impossibles', () => {
    expect(() => solveBeam({ type: 'simple', L: NaN, loads: [] })).toThrow('insuffisante')
    expect(() => solveBeam({ type: 'simple', L: 3, loads: [{ kind: 'point', value: 1, a: 4 }] })).toThrow('sort de la poutre')
  })
})

describe('expressions et unités', () => {
  it('évalue sans eval', () => {
    expect(compile('2x^2 - 3')(2)).toBe(5)
    expect(compile('-x^2')(3)).toBe(-9)
    expect(compile('sin(x)^2 + cos(x)^2')(1.3)).toBeCloseTo(1)
    expect(compile('y = 2,5 sin(pi x/2)')(1)).toBeCloseTo(2.5)
    expect(compile('exp(-x)(x+1)')(0)).toBe(1)
    for (const bad of ['alert(1)', 'x+', '2**3', 'window', '']) expect(() => compile(bad)).toThrow()
  })
  it('convertit', () => {
    expect(convert('Contrainte / pression', 235, 'MPa', 'N/mm²')).toBeCloseTo(235)
    expect(convert('Force', 1, 'kN', 'daN')).toBeCloseTo(100)
    expect(convert('Température', 100, '°C', '°F')).toBeCloseTo(212)
    expect(parseNumber('')).toBeUndefined(); expect(parseNumber('12,5')).toBe(12.5)
  })
})
