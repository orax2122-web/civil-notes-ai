import { describe, expect, it } from 'vitest'
import { circleSection, rectSection, shapeRects, solveContinuous, solveTruss } from '../src/eng/structures'
import { needsBackup } from '../src/safety'

describe('sections', () => {
  it('rectangle, creux, cercle', () => {
    const r = rectSection(shapeRects('rect', { b: 100, h: 200 }))
    expect(r.Ix).toBeCloseTo((100 * 200 ** 3) / 12); expect(r.Wx).toBeCloseTo((100 * 200 ** 2) / 6)
    expect(rectSection(shapeRects('hollow', { b: 100, h: 200, t: 10 })).Ix).toBeCloseTo((100 * 200 ** 3 - 80 * 180 ** 3) / 12)
    expect(circleSection(100).Ix).toBeCloseTo((Math.PI * 100 ** 4) / 64)
  })
  it('profil en T : centre de gravité et Huygens', () => {
    const t = rectSection(shapeRects('T', { b: 100, h: 120, tw: 20, tf: 20 }))
    expect(t.A).toBe(4000); expect(t.yg).toBeCloseTo(80)
    expect(t.Ix).toBeCloseTo((20 * 100 ** 3) / 12 + 2000 * 30 ** 2 + (100 * 20 ** 3) / 12 + 2000 * 30 ** 2)
  })
  it('refuse le chevauchement', () => expect(() => rectSection([{ b: 10, h: 10, x: 0, y: 0 }, { b: 10, h: 10, x: 5, y: 5 }])).toThrow('chevauchent'))
})

describe('poutres continues', () => {
  it('deux travées égales : 3qL/8, 10qL/8', () => {
    const s = solveContinuous({ L: 8, supports: [0, 4, 8].map((x) => ({ x, fixed: false })), loads: [{ kind: 'uniform', value: 10, a: 0, b: 8 }] })
    expect(s.reactions.map((r) => +r.R.toFixed(6))).toEqual([15, 50, 15])
    expect(s.Mmax.M).toBeCloseTo(-20, 4)
  })
  it('bi-encastrée : qL²/12 et flèche qL⁴/384EI', () => {
    const s = solveContinuous({ L: 6, E: 210, I: 8356, supports: [{ x: 0, fixed: true }, { x: 6, fixed: true }], loads: [{ kind: 'uniform', value: 10, a: 0, b: 6 }] })
    expect(s.reactions[0].M).toBeCloseTo(30); expect(s.reactions[1].M).toBeCloseTo(-30)
    expect(s.points[0].M).toBeCloseTo(-30, 3)
    expect(s.fmax!.value).toBeCloseTo((-10 * 6 ** 4) / (384 * 210 * 8356 * 0.01), 6)
  })
  it('encastrée-appuyée, force au milieu : 5P/16', () => {
    const s = solveContinuous({ L: 4, supports: [{ x: 0, fixed: true }, { x: 4, fixed: false }], loads: [{ kind: 'point', value: 16, a: 2 }] })
    expect(s.reactions[1].R).toBeCloseTo(5); expect(s.reactions[0].R).toBeCloseTo(11); expect(s.reactions[0].M).toBeCloseTo(12)
  })
  it('refuse l’instable', () => expect(() => solveContinuous({ L: 4, supports: [{ x: 0, fixed: false }], loads: [{ kind: 'point', value: 1, a: 2 }] })).toThrow('instable'))
})

describe('treillis', () => {
  const triangle = { nodes: [[0, 0], [4, 0], [2, 2]] as [number, number][], bars: [[0, 1], [1, 2], [0, 2]] as [number, number][], supports: [{ node: 0, x: true, y: true }, { node: 1, x: false, y: true }], loads: [{ node: 2, fx: 0, fy: 10 }] }
  it('triangle chargé au sommet', () => {
    const r = solveTruss(triangle)
    expect(r.forces[0]).toBeCloseTo(5); expect(r.forces[1]).toBeCloseTo(-5 * Math.SQRT2); expect(r.forces[2]).toBeCloseTo(-5 * Math.SQRT2)
    expect(r.reactions.map((s) => +s.ry.toFixed(6))).toEqual([5, 5]); expect(r.hyperstatic).toBe(false)
  })
  it('refuse un mécanisme', () => expect(() => solveTruss({ ...triangle, bars: [[0, 1], [1, 2]] })).toThrow('instable'))
})

describe('rappel de sauvegarde', () => {
  const lib = (updatedAt: number, pages = 2) => ({ folders: [], notebooks: [], pages: Array.from({ length: pages }, () => ({ updatedAt, elements: [] })) }) as any
  const day = 86_400_000
  it('seulement s’il y a du nouveau non sauvegardé', () => {
    expect(needsBackup(lib(5), 0, 10)).toBe(true)
    expect(needsBackup(lib(5, 1), 0, 10)).toBe(false)
    expect(needsBackup(lib(5), 6, 30 * day)).toBe(false)
    expect(needsBackup(lib(day), 1, 9 * day)).toBe(true)
    expect(needsBackup(lib(day), 1, 2 * day)).toBe(false)
  })
})
