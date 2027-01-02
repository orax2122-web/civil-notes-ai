import { describe, expect, it } from 'vitest'
import { DEFAULT_PAPER, MM, newPage } from '../src/model'
import { GAP, clampView, pageAt, stackLayout, visible } from '../src/stack'

const pages = Array.from({ length: 732 }, () => newPage('n', DEFAULT_PAPER))
const h = DEFAULT_PAPER.height * MM, step = h + GAP

describe('pages en continu', () => {
  const sheets = stackLayout(pages, 5)
  it('place les pages autour de la page courante', () => {
    expect(sheets[5].top).toBe(0)
    expect(sheets[4].top).toBeCloseTo(-step)
    expect(sheets[731].top).toBeCloseTo(726 * step)
    expect(visible(sheets, 10, h - 10)).toEqual([5, 5])
    expect(visible(sheets, -100, step + 100)).toEqual([4, 6])
    expect(pageAt(sheets, 3)).toBe(5)
    expect(pageAt(sheets, 400 * step + 50)).toBe(405)
    expect(pageAt(sheets, -2)).toBe(5)
    expect(pageAt(sheets, -GAP + 2)).toBe(4)
  })
  it('arrête le défilement au début et à la fin du document', () => {
    expect(clampView({ s: 1, x: 500, y: 1e9 }, sheets, 5, 1200, 700)).toMatchObject({ x: (1200 - sheets[5].width) / 2, y: 12 + 5 * step })
    expect(clampView({ s: 1, x: 0, y: -1e9 }, sheets, 5, 1200, 700).y).toBeCloseTo(700 - 12 - (726 * step + h))
  })
})
