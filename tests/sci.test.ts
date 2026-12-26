import { describe, expect, it } from 'vitest'
import { METHODS, solveLinear, type Method } from '../src/sci/linear'
import { NotLinear, parseSystem } from '../src/sci/parse'
import { prepare } from '../src/sci/nonlinear'

const values = (lines: string[], m: Method = 'gauss') => Object.fromEntries(solveLinear(lines, m).values.map((v) => [v.name, v.exact]))
const five = ['x+y+z+t+u=15', '2x−y+z=3', 'x+3y−t=3', 'z+t+2u=17', '3x−u=−2']

describe('systèmes linéaires', () => {
  it('résout les exemples à 2 et 3 inconnues', () => {
    expect(values(['2x + 3y = 12', '4x - y = 5'])).toEqual({ x: '27/14', y: '19/7' })
    expect(values(['x + y + z = 6', '2x - y + 3z = 14', '3x + 2y - z = 5'])).toEqual({ x: '32/13', y: '5/13', z: '41/13' })
  })
  it('donne le même résultat à 5 inconnues avec chaque méthode, vérifié exactement', () => {
    for (const m of Object.keys(METHODS) as Method[]) {
      const s = solveLinear(five, m)
      expect(s.method).toBe(METHODS[m])
      expect(s.kind).toBe('unique')
      expect(values(five, m)).toEqual({ x: '1', y: '2', z: '3', t: '4', u: '5' })
      expect(s.checks).toHaveLength(5)
      expect(s.checks.every((c) => c.endsWith('✓'))).toBe(true)
    }
  })
  it('reconnaît un système incompatible et un système indéterminé', () => {
    for (const m of Object.keys(METHODS) as Method[]) {
      expect(solveLinear(['x+y=1', '2x+2y=3'], m).kind).toBe('none')
      const s = solveLinear(['x+y+z=6', 'x−y=0', '2x+2y+2z=12'], m)
      expect(s.kind).toBe('infinite')
      expect(s.values.map((v) => v.exact)).toEqual(['−(1/2)z + 3', '−(1/2)z + 3', 'z (libre)'])
      expect(s.checks.every((c) => c.endsWith('✓'))).toBe(true)
    }
  })
  it('lit les écritures naturelles, les coefficients nuls et les fractions', () => {
    expect(values(['(x − 1)/2 + 0y = 1,5', '2(x + y) = y + 10'])).toEqual({ x: '4', y: '2' })
    expect(values(['0,1x + 0,2y = 0,3', 'x − y = 0'])).toEqual({ x: '1', y: '1' })
    expect(values(['x1 + x2 = 3', 'x1 − x2 = 1'])).toEqual({ x1: '2', x2: '1' })
  })
  it('refuse ce qui n’est pas valide', () => {
    expect(() => parseSystem(['x + y'])).toThrow('égalité')
    expect(() => parseSystem(['x + = 2'])).toThrow('Équation 1')
    expect(() => parseSystem(['a+b+c+d+f+g=1'])).toThrow('5 au maximum')
    expect(() => parseSystem(['x/0 = 1'])).toThrow('zéro')
    for (const bad of ['xy = 2', 'x^2 = 4', '1/x = 2', 'sin(x) = 0']) expect(() => parseSystem([bad])).toThrow(NotLinear)
  })
  it('prépare un système non linéaire et bloque les caractères dangereux', () => {
    expect(prepare(['x^2 + y^2 = 25', 'x − y = 1']).variables).toEqual(['x', 'y'])
    expect(prepare(['sin(x) + 2xy = 0', 'exp(y) = x']).variables).toEqual(['x', 'y'])
    expect(() => prepare(['x.__class__ = 1'])).toThrow('non accepté')
    expect(() => prepare(['x^2 = 4', 'x = 2'])).toThrow('il en faut autant')
  })
})
