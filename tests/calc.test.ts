import { describe, expect, it } from 'vitest'
import { calculate, show } from '../src/calc'

describe('calculatrice scientifique', () => {
  it('priorités et notation française', () => {
    expect(calculate('2+3×4')).toBe(14)
    expect(calculate('12,5÷5')).toBe(2.5)
    expect(calculate('−3²')).toBe(-9)
    expect(calculate('2^3^2')).toBe(512)
    expect(calculate('0,1+0,2−0,3')).toBe(0)
    expect(calculate('1÷2ᴇ3')).toBe(0.0005)
    expect(calculate('1ᴇ−15')).toBe(1e-15)
  })
  it('trigonométrie', () => {
    expect(calculate('sin(30)²')).toBe(0.25)
    expect(calculate('sin(180)')).toBe(0)
    expect(calculate('cos(π)', 'RAD')).toBe(-1)
    expect(calculate('tan(50)', 'GRAD')).toBeCloseTo(1)
    expect(calculate('asin(0,5)')).toBeCloseTo(30)
    expect(calculate('atanh(tanh(1))')).toBeCloseTo(1)
    expect(() => calculate('tan(90)')).toThrow('pas définie')
  })
  it('racines, puissances, combinatoire', () => {
    expect(calculate('√(16)+2π', 'RAD')).toBeCloseTo(4 + 2 * Math.PI)
    expect(calculate('√(9')).toBe(3)
    expect(calculate('∛(−8)')).toBe(-2)
    expect(calculate('3ˣ√8')).toBe(2)
    expect(calculate('5!')).toBe(120)
    expect(calculate('5 nCr 2')).toBe(10)
    expect(calculate('5 nPr 2×3')).toBe(60)
    expect(calculate('200×15%')).toBe(30)
    expect(calculate('4^(−1)+Ans', 'DEG', 2)).toBe(2.25)
    expect(calculate('log(1000)+ln(e^(2))')).toBe(5)
  })
  it('affichages', () => {
    expect(show(12345.5, 'SCI')).toBe('1,23455ᴇ4')
    expect(show(12345.5, 'ING')).toBe('12,3455ᴇ3')
    expect(show(0.00025, 'ING')).toBe('250ᴇ-6')
    expect(calculate(show(1e-7))).toBe(1e-7)
  })
  it('refuse au lieu d’inventer', () => {
    for (const bad of ['', '2+', '1÷0', '√(−1)', 'alert(1)', '2x', '1..2', '2,5!', '2 nCr 3']) expect(() => calculate(bad), bad).toThrow()
  })
})
