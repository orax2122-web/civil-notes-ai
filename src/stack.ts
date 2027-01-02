/** Les pages d'un document les unes sous les autres, comme dans les logiciels de notes. Unités : celles de la feuille. */
import { MM, type Page } from './model'

export const GAP = 14

/** `end` : bas de la rangée (la plus haute des pages qui s'y trouvent). */
export interface Sheet { top: number; left: number; width: number; height: number; end: number }

/**
 * Place de chaque page par rapport à la page « anchor ». Une colonne : pages centrées les unes sur les autres ;
 * deux colonnes : côte à côte de part et d'autre du milieu, comme un livre ouvert.
 */
export function stackLayout(pages: Page[], anchor: number, columns: 1 | 2 = 1): Sheet[] {
  const sheets: Sheet[] = []
  let y = 0
  for (let i = 0; i < pages.length; i += columns) {
    const row = pages.slice(i, i + columns), height = Math.max(...row.map((p) => p.paper.height * MM))
    row.forEach((p, j) => {
      const width = p.paper.width * MM
      sheets.push({ top: y, left: columns === 1 ? -width / 2 : j ? GAP / 2 : -GAP / 2 - width, width, height: p.paper.height * MM, end: y + height })
    })
    y += height + GAP
  }
  const at = sheets[anchor] ?? sheets[0]
  if (!at) return sheets
  const { top, left } = at
  return sheets.map((s) => ({ ...s, top: s.top - top, end: s.end - top, left: s.left - left }))
}

/** Première et dernière pages touchant la bande [from, to]. */
export function visible(sheets: Sheet[], from: number, to: number): [number, number] {
  let low = 0, high = sheets.length - 1
  while (low < high) { const mid = (low + high) >> 1; if (sheets[mid].end <= from) low = mid + 1; else high = mid }
  let last = low
  while (last + 1 < sheets.length && sheets[last + 1].top < to) last++
  return [low, last]
}

/** Page située au point (x, y) (la plus proche dans un intervalle). */
export function pageAt(sheets: Sheet[], y: number, x = -Infinity): number {
  let [i] = visible(sheets, y, y)
  const before = sheets[i - 1]
  if (before && y < sheets[i].top && y - before.end < sheets[i].top - y) i--
  // Côte à côte : la page de gauche ou celle de droite.
  while (i > 0 && sheets[i - 1].top === sheets[i].top) i--
  while (sheets[i + 1]?.top === sheets[i].top && x >= sheets[i + 1].left) i++
  return i
}

/** Le point est-il sur la page ? */
export const inside = (s: Sheet, x: number, y: number) => x >= s.left && x <= s.left + s.width && y >= s.top && y <= s.top + s.height

/** Borne le déplacement de la feuille (pixels d'écran) : on ne perd jamais le document hors de l'écran. */
export function clampView(view: { s: number; x: number; y: number }, sheets: Sheet[], anchor: number, width: number, height: number) {
  const { s } = view, page = sheets[anchor], first = sheets[0], last = sheets[sheets.length - 1]
  // Côte à côte, c'est la double page qu'on borne ; sinon la page courante.
  const spread = sheets.some((p, i) => i > 0 && p.top === sheets[i - 1].top)
  const from = spread ? Math.min(...sheets.map((p) => p.left)) : 0
  const wide = (spread ? Math.max(...sheets.map((p) => p.left + p.width)) - from : page.width) * s
  const x = (wide <= width ? (width - wide) / 2 : Math.min(12, Math.max(width - wide - 12, view.x + from * s))) - from * s
  const highest = 12 - first.top * s, lowest = Math.min(highest, height - 12 - (last.top + last.height) * s)
  return { s, x, y: Math.min(highest, Math.max(lowest, view.y)) }
}
