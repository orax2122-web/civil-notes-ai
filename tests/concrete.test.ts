import { describe, expect, it } from 'vitest'
import { NORMS, OPS, fieldsFor, solveConcrete, type Norm, type Op } from '../src/sci/concrete'

const example = (n: Norm, op: Op, patch: Record<string, string> = {}) => ({ ...Object.fromEntries(fieldsFor(op, n).map((f) => [f.key, String(f.example)])), ...patch })
const solve = (n: Norm, op: Op, patch: Record<string, string> = {}) => solveConcrete(n, op, example(n, op, patch))
const value = (text: string) => Number(text.replace(/[^0-9,]/g, '').replace(',', '.'))

describe('béton armé', () => {
  it('calcule chaque exemple dans les quatre normes', () => {
    for (const n of Object.keys(NORMS) as Norm[]) for (const op of Object.keys(OPS) as Op[]) expect(() => solve(n, op)).not.toThrow()
  })
  // Valeurs calculées à la main : b = 300, d = 500, M = 200 kN·m.
  it.each([['ec', '30', 991], ['csa', '30', 1298], ['aci', '30', 1128], ['bael', '30', 1006]] as const)('dimensionne la flexion (%s)', (n, fc, As) => {
    expect(value(solve(n, 'design', { fc }).summary.split('=')[1].replace('mm²', ''))).toBeCloseTo(As, -0.5)
  })
  it.each(Object.keys(NORMS) as Norm[])('retrouve le moment à partir des aciers (%s)', (n) => {
    const As = solve(n, 'design').results[0].split('=')[1].replace('mm²', '')
    const M = solve(n, 'capacity', { As: String(value(As)) }).summary
    expect(value(M.split('=')[1])).toBeGreaterThan(199)
    expect(value(M.split('=')[1])).toBeLessThan(201)
  })
  it('combine les charges', () => {
    expect(solve('ec', 'loads').summary).toContain('42')
    expect(solve('bael', 'loads').summary).toContain('42')
    expect(solve('csa', 'loads').summary).toContain('40')
    expect(solve('aci', 'loads').summary).toContain('40')
  })
  it('calcule le poteau', () => {
    // EC : (120000 − 1600)·20 + 1600·400 = 3008 kN
    expect(solve('ec', 'column').summary).toContain('3 008')
    // ACI : 0,65·0,8·(0,85·30·118400 + 420·1600) = 1919 kN
    expect(solve('aci', 'column').summary).toContain('1 919')
    // BAEL, fc28 = 25 : λ = 34,64 ; α = 0,710 ; Br = 280·380
    expect(solve('bael', 'column').summary).toContain('1 895')
  })
  it('refuse ou signale les cas hors limites', () => {
    expect(solve('ec', 'design', { M: '900' }).summary).toContain('insuffisante')
    expect(solve('csa', 'shear', { V: '2000' }).summary).toContain('insuffisante')
    expect(solve('bael', 'shear', { V: '900' }).summary).toContain('insuffisante')
    expect(() => solve('aci', 'design', { d: '600' })).toThrow('hauteur utile')
    expect(() => solveConcrete('ec', 'design', {})).toThrow('case vide')
    expect(() => solve('ec', 'design', { b: '-3' })).toThrow('positif')
    expect(() => solve('bael', 'column', { lf: '9000' })).toThrow('élancement')
  })
})
