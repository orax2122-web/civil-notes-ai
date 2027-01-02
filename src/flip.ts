/** Décide si un glissement doit tourner la page : 1 suivante, -1 précédente, 0 rien. */
export interface Swipe { dx: number; dy: number; /** Position de la feuille à l'écran avant le geste. */ left: number; top: number; right: number; bottom: number; width: number; height: number }

const FAR = 60

export function flipDirection({ dx, dy, left, top, right, bottom, width, height }: Swipe): 0 | 1 | -1 {
  // Vers le côté : seulement si la feuille n'a rien de plus à montrer en largeur.
  if (Math.abs(dx) > FAR && Math.abs(dx) > Math.abs(dy) * 1.5) return left >= -8 && right <= width + 8 ? (dx < 0 ? 1 : -1) : 0
  // Vers le haut ou le bas : seulement en partant du bord de la feuille, pour ne pas tourner en la faisant défiler.
  if (Math.abs(dy) > FAR && Math.abs(dy) > Math.abs(dx)) return dy < 0 ? (bottom <= height + 8 ? 1 : 0) : top >= -8 ? -1 : 0
  return 0
}
