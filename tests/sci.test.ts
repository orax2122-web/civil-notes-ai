import { describe, expect, it } from 'vitest'
import { METHODS, solveLinear, type Method } from '../src/sci/linear'
import { NotLinear, parseSystem } from '../src/sci/parse'
import { prepare } from '../src/sci/nonlinear'
import { prepareEquation } from '../src/sci/equation'
import { OPERATIONS, prepareAnalysis } from '../src/sci/analysis'
import { compute, parseMatrix } from '../src/sci/matrix'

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

describe('matrices exactes', () => {
  const m = (t: string) => parseMatrix(t.split(';').map((r) => r.trim().split(' ')), 'A')
  const A = m('2 1 0; 1 2 1; 0 1 2')
  it('calcule et vérifie', () => {
    expect(compute('det', A).summary).toBe('det(A) = 4')
    expect(compute('det', m('1/2 1; 3 4')).summary).toBe('det(A) = −1')
    expect(compute('rank', m('1 2 3; 2 4 6; 1 0 1')).summary).toBe('rang(A) = 2')
    expect(compute('inverse', A).matrices[0].rows[0]).toEqual(['3/4', '−1/2', '1/4'])
    expect(compute('inverse', m('1 2; 2 4')).summary).toContain('pas inversible')
    for (const op of ['inverse', 'adjugate', 'lu'] as const) expect(compute(op, m('0 2 1; 1 1 0; 2 0 3')).checks.every((c) => c.endsWith('✓'))).toBe(true)
    expect(compute('mul', m('1 2; 3 4'), m('5 6; 7 8')).matrices[0].rows).toEqual([['19', '22'], ['43', '50']])
    expect(compute('add', m('1 2'), m('−1 0,5')).matrices[0].rows).toEqual([['0', '5/2']])
    expect(compute('transpose', m('1 2 3')).matrices[0].rows).toEqual([['1'], ['2'], ['3']])
    expect(compute('solve', m('2 0; 0 0'), m('4; 0')).summary).toContain('Infinité')
  })
  it('refuse les dimensions et les cases non valides', () => {
    expect(() => compute('det', m('1 2'))).toThrow('carrée')
    expect(() => compute('mul', m('1 2'), m('1 2'))).toThrow('colonnes')
    expect(() => parseMatrix([['x']], 'A')).toThrow('n’est pas un nombre')
  })
})

describe('équations', () => {
  it('reconnaît l’inconnue, sans prendre e ni i pour des inconnues', () => {
    expect(prepareEquation('e^x = 2').variable).toBe('x')
    expect(prepareEquation('z^2 + i = 0').variable).toBe('z')
    expect(() => prepareEquation('x + y = 2')).toThrow('Plusieurs inconnues')
    expect(prepare(['e^x + y = 2', 'x = y']).variables).toEqual(['x', 'y'])
  })
})

describe('saisie de l’analyse', () => {
  it('accepte chaque exemple proposé', () => {
    for (const [op, o] of Object.entries(OPERATIONS)) expect(() => prepareAnalysis(op, Object.fromEntries(o.fields.map((f) => [f.key, f.value])))).not.toThrow()
  })
  it('refuse les saisies non valides', () => {
    expect(() => prepareAnalysis('derive', { f: '', var: 'x', order: '1' })).toThrow('case vide')
    expect(() => prepareAnalysis('derive', { f: 'x', var: 'xy', order: '1' })).toThrow('une seule lettre')
    expect(() => prepareAnalysis('derive', { f: 'x.__class__', var: 'x', order: '1' })).toThrow('non accepté')
    expect(prepareAnalysis('series', { f: '1/n!', var: 'n', a: '0', b: '∞' })).toEqual({ f: '1/n!', var: 'n', a: '0', b: '∞' })
  })
})
