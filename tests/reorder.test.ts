import { describe, expect, it } from 'vitest'
import { moveTo } from '../src/reorder'

describe('classer les documents', () => {
  it('déplace un élément à la place d’un autre', () => {
    expect(moveTo(['a', 'b', 'c', 'd'], 'a', 'c')).toEqual(['b', 'c', 'a', 'd'])
    expect(moveTo(['a', 'b', 'c', 'd'], 'd', 'a')).toEqual(['d', 'a', 'b', 'c'])
    expect(moveTo(['a', 'b'], 'a', 'z')).toEqual(['a', 'b'])
  })
})
