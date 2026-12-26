import { describe, expect, it } from 'vitest'
import { derivative, determinant, integrate, inverse, linearSystem, parseMatrix, product, regression, solve, statistics } from '../src/eng/advanced'
import { compile } from '../src/eng/math'

describe('équations', () => {
  it('racines simples, doubles, transcendantes', () => {
    expect(solve('x^2 - 5x + 6 = 0', -100, 100).map((v) => +v.toFixed(6))).toEqual([2, 3])
    expect(solve('(x-1)^2', -10, 10)[0]).toBeCloseTo(1, 4)
    expect(solve('cos(x) = x', -10, 10)[0]).toBeCloseTo(0.739085)
    expect(solve('x^2 + 1 = 0', -10, 10)).toEqual([])
  })
  it('n’invente pas de solution sur une asymptote', () => expect(solve('1/(x-1) = 0', -10, 10)).toEqual([]))
})
describe('matrices et systèmes', () => {
  const A = parseMatrix('2 1\n1 -1', 'A')
  it('déterminant, inverse, produit', () => {
    expect(determinant(A)).toBeCloseTo(-3)
    product(A, inverse(A)).forEach((r, i) => r.forEach((v, j) => expect(v).toBeCloseTo(+(i === j))))
  })
  it('système', () => expect(linearSystem(parseMatrix('2 1 5\n1 -1 1', 'S'))).toEqual([2, 1]))
  it('refuse le singulier', () => {
    expect(() => inverse([[1, 2], [2, 4]])).toThrow('non inversible')
    expect(() => linearSystem([[1, 1, 2], [2, 2, 5]])).toThrow('singulier')
  })
})
describe('statistiques et analyse', () => {
  it('moyenne, écarts, régression', () => {
    const s = statistics([2, 4, 4, 4, 5, 5, 7, 9])
    expect(s.mean).toBe(5); expect(s.sigma).toBe(2); expect(s.median).toBe(4.5)
    expect(regression([0, 1, 2], [1, 3, 5])).toEqual({ a: 2, b: 1, r2: 1 })
  })
  it('intégrale et dérivée', () => {
    expect(integrate(compile('x^2'), 0, 3)).toBeCloseTo(9)
    expect(derivative(compile('x^3'), 2)).toBeCloseTo(12, 4)
    expect(() => integrate(compile('1/x'), -1, 1)).toThrow()
    expect(() => integrate(compile('1/(x-0,3333)'), 0, 1)).toThrow()
    expect(() => derivative(compile('abs(x)'), 0)).toThrow()
  })
})
