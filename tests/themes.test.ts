import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { THEMES } from '../src/themes'

const css = readFileSync('src/style.css', 'utf8')
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05)

describe('thèmes sombres', () => {
  it.each(THEMES.filter(([id]) => id !== 'slate'))('%s reste lisible', (id) => {
    const rule = css.match(new RegExp(`data-palette=${id}\\] \\{([^}]*)\\}`))![1]
    const v = Object.fromEntries([...rule.matchAll(/--(\w+):(#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]))
    for (const back of [v.bg, v.panel]) for (const front of [v.ink, v.muted, v.accent]) expect(contrast(front, back)).toBeGreaterThan(4.5)
    expect(contrast(v.ink, v.on)).toBeGreaterThan(4.5)
  })
})
