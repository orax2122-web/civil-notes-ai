import { describe, expect, it } from 'vitest'
import { SHEETS, bearingFactors, friction, phi, solveSheet } from '../src/sci/sheets'
import { solveFrame } from '../src/sci/frame'

const run = (id: string, patch: Record<string, string> = {}) => solveSheet(id, { ...Object.fromEntries(SHEETS[id].fields.map((f) => [f.key, f.example])), ...patch })
const all = (id: string, patch: Record<string, string> = {}) => { const r = run(id, patch); return [r.summary, ...r.results].join(' | ') }

describe('fiches de calcul', () => {
  it('calcule chaque exemple', () => { for (const id of Object.keys(SHEETS)) expect(run(id).summary, id).not.toContain('NaN') })
  it('résistance des matériaux', () => {
    expect(all('axial')).toBe('σ = 80 MPa ; ΔL = 1,2 mm')
    expect(all('shearStress')).toContain('1,5 MPa')
    expect(all('mohr')).toContain('σ1 = 100 MPa ; σ2 = 0 MPa')
    expect(all('buckling')).toContain('745,2 kN') // π²·200000·604e4 / 4000²
    expect(all('buckling', { L: '0,5' })).toContain('non valable')
    expect(all('inertia', { r: '100;200;0;0' })).toContain('G (50 ; 100)')
    expect(all('inertia', { r: '100;200;0;0' })).toContain('Ixy = 0 mm⁴')
  })
  it('hydraulique', () => {
    expect(all('wall')).toContain('F = 44,14 kN à 1 m')
    expect(friction(1000, 0)).toBeCloseTo(0.064)
    const f = friction(1e5, 0.001) // Colebrook
    expect(1 / Math.sqrt(f)).toBeCloseTo(-2 * Math.log10(0.001 / 3.7 + 2.51 / (1e5 * Math.sqrt(f))), 8)
    expect(all('channel')).toContain('fluvial')
  })
  it('géotechnique', () => {
    const N = bearingFactors(30)
    expect(N.Nq).toBeCloseTo(18.4, 1); expect(N.Nc).toBeCloseTo(30.14, 1); expect(N.Ng).toBeCloseTo(22.4, 1)
    expect(bearingFactors(0).Nc).toBeCloseTo(5.14, 2)
    // 1,5 m sec à 18, 0,5 à 19, puis 2 m à 20 ; u = 9,81·2,5
    expect(all('stresses')).toContain('σ′v = 51,97 kPa')
    expect(all('rankine')).toContain('Pa = 61,33 kN/m')
    expect(all('settlement')).toContain('153') // 4/1,9·0,3·log(140/80) = 153,5 mm
    expect(() => run('stresses', { z: '20' })).toThrow('couches')
  })
  it('probabilités et suites', () => {
    expect(all('counting')).toContain('C(10, 3) = 120')
    expect(all('binomial')).toContain('0,266828')
    expect(phi(1.96)).toBeCloseTo(0.975, 4)
    expect(all('sequence')).toContain('u10 = 32')
    expect(() => run('binomial', { p: '2' })).toThrow()
    expect(() => run('counting', { k: '2,5' })).toThrow('entier')
  })
})

describe('portique', () => {
  const base = { supports: [{ node: 0, type: 'E' }], udl: [] as { bar: number; q: number }[], loads: [] as any[], EA: 1e7, EI: 1000 }
  it('console : flèche PL³/3EI et moment PL', () => {
    const r = solveFrame({ ...base, nodes: [[0, 0], [2, 0]], bars: [[0, 1]], loads: [{ node: 1, fx: 0, fy: -10, m: 0 }] })
    expect(r.displacements[1][1]).toBeCloseTo((-10 * 8) / 3000)
    expect(r.members[0].M0).toBeCloseTo(-20)
    expect(r.reactions[0].ry).toBeCloseTo(10)
  })
  it('poutre bi-encastrée : qL²/12 aux appuis, qL²/24 au milieu', () => {
    const r = solveFrame({ ...base, nodes: [[0, 0], [6, 0]], bars: [[0, 1]], supports: [{ node: 0, type: 'E' }, { node: 1, type: 'E' }], udl: [{ bar: 0, q: 10 }] })
    expect(r.members[0].M0).toBeCloseTo(-30); expect(r.members[0].M1).toBeCloseTo(-30)
    expect(r.members[0].M0 + r.members[0].V0 * 3 - (10 * 9) / 2).toBeCloseTo(15)
  })
  it('portique : équilibre, et mécanisme refusé', () => {
    const r = run('frame')
    expect(r.checks[0]).toContain('✓')
    expect(r.frame!.reactions.reduce((s, x) => s + x.ry, 0)).toBeCloseTo(100)
    expect(() => run('frame', { supports: '1;R' })).toThrow('instable')
    expect(() => run('frame', { bars: '1;9' })).toThrow('n’existe pas')
  })
})
