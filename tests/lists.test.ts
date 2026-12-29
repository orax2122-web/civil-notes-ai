import { describe, expect, it } from 'vitest'
import { formatNumber, markerText } from '../src/office/lists'

describe('puces et numéros Word', () => {
  it('écrit les numéros dans chaque style', () => {
    expect(formatNumber(3, 'decimal')).toBe('3')
    expect(formatNumber(2, 'lower-alpha')).toBe('b')
    expect(formatNumber(14, 'upper-roman')).toBe('XIV')
    expect(markerText('"" counter(a, decimal) "." counter(b, lower-alpha) ")\\9 "', (n) => (n === 'a' ? 2 : 3))).toBe('2.c)\t')
  })
  it('remplace les puces des polices absentes', () => {
    expect(markerText('"\uF0B7\\9 "', () => 0)).toBe('•\t')
    expect(markerText('"\uF0A7"', () => 0)).toBe('▪')
  })
})
