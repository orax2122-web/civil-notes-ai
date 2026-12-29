/**
 * Puces et numéros d'un document Word rendu : docx-preview les dessine avec des compteurs CSS, perdus quand
 * la page devient une image. On les écrit ici en vrai texte.
 */

/** Puces des polices Symbol et Wingdings, absentes d'Android. */
const BULLETS: Record<string, string> = { '\uF0B7': '•', '\uF0A7': '▪', '\uF0D8': '➢', '\uF0FC': '✓', '\uF076': '❖', '\uF0E0': '→', '\uF0A8': '◆', '\uF02D': '–', '\uF06F': '○', '\uF071': '❑' }

const unescapeCss = (s: string) => s.replace(/\\([0-9a-fA-F]{1,6}) ?|\\(.)/g, (_, hex, ch) => (hex ? String.fromCodePoint(parseInt(hex, 16)) : ch))

export function formatNumber(n: number, style: string): string {
  if (/alpha|latin/.test(style)) {
    const letter = String.fromCharCode(97 + ((n - 1) % 26)).repeat(Math.floor((n - 1) / 26) + 1)
    return style.startsWith('upper') ? letter.toUpperCase() : letter
  }
  if (style.includes('roman')) {
    let out = '', rest = n
    for (const [value, sign] of [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']] as const)
      while (rest >= value) { out += sign; rest -= value }
    return style.startsWith('upper') ? out.toUpperCase() : out
  }
  return style === 'decimal-leading-zero' && n < 10 ? `0${n}` : String(n)
}

/** Texte d'un « content » CSS : chaînes et compteurs. */
export function markerText(content: string, count: (name: string) => number): string {
  let out = ''
  for (const m of content.matchAll(/"((?:\\.|[^"\\])*)"|counter\(\s*([\w-]+)\s*(?:,\s*([\w-]+)\s*)?\)/g))
    out += m[2] ? formatNumber(count(m[2]), m[3] ?? 'decimal') : unescapeCss(m[1])
  return [...out].map((c) => BULLETS[c] ?? (c >= '\uE000' && c <= '\uF8FF' ? '•' : c)).join('')
}

const counters = (value: string) => [...value.matchAll(/([A-Za-z_][\w-]*)(?:\s+(-?\d+))?/g)].filter((m) => m[1] !== 'none').map((m) => [m[1], m[2] === undefined ? undefined : +m[2]] as const)

export function materializeLists(host: HTMLElement) {
  const rules = Array.from(host.querySelectorAll('style')).flatMap((s) => Array.from(s.sheet?.cssRules ?? [])).filter((r): r is CSSStyleRule => r instanceof CSSStyleRule)
  const markers = new Map<string, CSSStyleDeclaration>(), starts = new Map<string, number>()
  for (const rule of rules) {
    const level = rule.selectorText.match(/^p\.(docx-num-[\w-]+?)::?before$/)
    if (level) markers.set(level[1], rule.style)
    for (const [name, value] of counters(rule.style.counterReset)) if (value !== undefined && !starts.has(name)) starts.set(name, value)
  }
  if (!markers.size) return
  const now = new Map<string, number>()
  const value = (name: string) => now.get(name) ?? starts.get(name) ?? 0
  for (const p of host.querySelectorAll<HTMLElement>('p[class*="docx-num-"]')) {
    const key = Array.from(p.classList).find((c) => markers.has(c))
    if (!key) continue
    const style = markers.get(key)!
    for (const [name, step] of counters(style.counterIncrement)) now.set(name, value(name) + (step ?? 1))
    // Comme dans Word, un niveau supérieur fait recommencer les niveaux en dessous.
    const [, list, level] = key.match(/^docx-num-(.+)-(\d+)$/) ?? []
    for (const name of [...now.keys()]) {
      const other = name.match(/^docx-num-(.+)-(\d+)$/)
      if (other && other[1] === list && +other[2] > +level) now.delete(name)
    }
    const span = document.createElement('span')
    const text = markerText(style.content, value)
    span.textContent = text.replace(/\t/g, '')
    span.style.cssText = 'display:inline-block;min-width:18pt;text-indent:0;padding-right:2pt'
    if (/counter\(/.test(style.content)) span.style.fontFamily = style.fontFamily
    span.style.color = style.color
    p.prepend(span)
    p.classList.add('cn-marked')
  }
  // Word ne laisse pas d'espace entre les éléments d'une même liste.
  for (const p of host.querySelectorAll<HTMLElement>('p.cn-marked'))
    if (p.nextElementSibling?.className === p.className) { p.style.marginBottom = '0'; (p.nextElementSibling as HTMLElement).style.marginTop = '0' }
  const off = document.createElement('style')
  off.textContent = '.docx-wrapper p.cn-marked::before, p.cn-marked::before { content: none !important }'
  host.append(off)
}
