import { describe, expect, it } from 'vitest'
import { spread } from '../src/office/edit'

describe('modifier un texte en gardant ses styles', () => {
  it('ne réécrit que les caractères changés', () => {
    expect(spread(['La charge ', 'totale', ' vaut 10 kN'], 'La charge totale vaut 25 kN')).toEqual(['La charge ', 'totale', ' vaut 25 kN'])
    expect(spread(['La charge ', 'totale', ' vaut'], 'La charge maximale vaut')).toEqual(['La charge ', 'maximale', ' vaut'])
    expect(spread(['abc'], 'abc')).toEqual(['abc'])
    expect(spread(['ab', 'cd'], '')).toEqual(['', ''])
    expect(spread(['ab', 'cd'], 'Xabcd').join('')).toBe('Xabcd')
    expect(spread(['ab', 'cd'], 'abcdY')).toEqual(['ab', 'cdY'])
  })
  it('redonne toujours le texte demandé', () => {
    const parts = ['Poutre ', 'IPE', ' 200', '', ' appuyée']
    for (const next of ['Poutre HEA 200 appuyée', 'IPE', 'Une poutre IPE 200 appuyée aux deux bouts', 'aaaa', '']) expect(spread(parts, next).join('')).toBe(next)
  })
})
