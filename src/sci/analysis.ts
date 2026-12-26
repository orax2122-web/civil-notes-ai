/** Formulaires de l'analyse : champs de chaque opération et contrôle de la saisie. */
import { ask } from './engine'
import type { Step } from './linear'
import { check } from './nonlinear'

export type Group = 'derivatives' | 'integrals' | 'limits' | 'algebra' | 'complex' | 'trigonometry'
const CALCULUS: Group[] = ['derivatives', 'integrals', 'limits']
export interface Field { key: string; label: string; value: string; kind?: 'variable' | 'number' | 'equation' | 'inequality' | 'choice' | 'optional'; options?: [string, string][] }
export interface Operation { group: Group; label: string; fields: Field[] }
export interface AnalysisResult { summary: string; method: string; formula: string; steps: Step[]; results: string[]; checks: string[]; note: string; detailed: boolean }

const f = (value: string, label = 'Fonction f'): Field => ({ key: 'f', label, value })
const v = (key: string, value: string, label = 'Variable'): Field => ({ key, label, value, kind: 'variable' })
const t = (key: string, value: string, label: string): Field => ({ key, label, value })
const n = (key: string, value: string, label: string): Field => ({ key, label, value, kind: 'number' })
/** Liste de choix : le premier est la valeur par défaut. */
const c = (key: string, label: string, options: [string, string][]): Field => ({ key, label, value: options[0][0], kind: 'choice', options })
const o = (key: string, label: string): Field => ({ key, label, value: '', kind: 'optional' })
const UNIT = c('unit', 'Angles en', [['deg', 'degrés'], ['rad', 'radians']])

export const OPERATIONS: Record<string, Operation> = {
  derive: { group: 'derivatives', label: 'Dérivée (simple, successive ou partielle)', fields: [f('x^2 * sin(x)'), v('var', 'x'), n('order', '1', 'Ordre')] },
  gradient: { group: 'derivatives', label: 'Toutes les dérivées partielles', fields: [f('x^2 y + y^3')] },
  implicit: { group: 'derivatives', label: 'Dérivation implicite (dy/dx)', fields: [{ key: 'f', label: 'Relation entre x et y', value: 'x^2 + y^2 = 25', kind: 'equation' }] },
  study: { group: 'derivatives', label: 'Points critiques, extrema et variations', fields: [f('x^3 - 3x')] },
  definite: { group: 'integrals', label: 'Intégrale définie ou impropre', fields: [f('x^2'), v('var', 'x'), t('a', '0', 'De'), t('b', '3', 'à (∞ accepté)')] },
  indefinite: { group: 'integrals', label: 'Primitive (intégrale indéfinie)', fields: [f('x * cos(x)'), v('var', 'x')] },
  double: { group: 'integrals', label: 'Intégrale double', fields: [f('x y'), v('var', 'y', 'Variable intérieure'), t('a', '0', 'de'), t('b', 'x', 'à'), v('var2', 'x', 'Variable extérieure'), t('c', '0', 'de'), t('d', '1', 'à')] },
  triple: { group: 'integrals', label: 'Intégrale triple', fields: [f('1'), v('var', 'z', 'Variable intérieure'), t('a', '0', 'de'), t('b', '1', 'à'), v('var2', 'y', 'Variable du milieu'), t('c', '0', 'de'), t('d', '2', 'à'), v('var3', 'x', 'Variable extérieure'), t('g', '0', 'de'), t('h', '3', 'à')] },
  limit: { group: 'limits', label: 'Limite', fields: [f('sin(x)/x'), v('var', 'x'), t('point', '0', 'en (∞ accepté)'), c('side', 'Côté', [['both', 'des deux côtés'], ['left', 'à gauche'], ['right', 'à droite']])] },
  taylor: { group: 'limits', label: 'Développement limité (Taylor)', fields: [f('exp(x)'), v('var', 'x'), t('point', '0', 'au point'), n('order', '4', 'Ordre')] },
  series: { group: 'limits', label: 'Somme de suite ou de série', fields: [f('1/n^2', 'Terme général'), v('var', 'n', 'Indice'), t('a', '1', 'de'), t('b', '∞', 'à (∞ accepté)')] },
  factor: { group: 'algebra', label: 'Factoriser', fields: [f('x^2 - 5x + 6', 'Expression'), c('field', 'Sur', [['real', 'les rationnels'], ['complex', 'les complexes']])] },
  expand: { group: 'algebra', label: 'Développer', fields: [f('(x+2)^3', 'Expression')] },
  simplify: { group: 'algebra', label: 'Simplifier', fields: [f('(x^2-1)/(x-1)', 'Expression')] },
  together: { group: 'algebra', label: 'Réduire en une seule fraction', fields: [f('1/x + 1/(x+1)', 'Expression')] },
  apart: { group: 'algebra', label: 'Éléments simples', fields: [f('(3x+5)/(x^2-1)', 'Expression')] },
  division: { group: 'algebra', label: 'Division de polynômes, PGCD, PPCM', fields: [f('x^3 - 1', 'Dividende'), t('g', 'x - 1', 'Diviseur')] },
  parametric: { group: 'algebra', label: 'Équation avec paramètres', fields: [{ key: 'f', label: 'Équation', value: 'a x + b = 0', kind: 'equation' }, v('var', 'x', 'Inconnue')] },
  inequality: { group: 'algebra', label: 'Inéquation', fields: [{ key: 'f', label: 'Inéquation', value: 'x^2 - 5x + 6 >= 0', kind: 'inequality' }] },
  forms: { group: 'complex', label: 'Calculer et donner les formes', fields: [f('(3+4i)/(1-2i)', 'Nombre complexe z')] },
  roots: { group: 'complex', label: 'Racines n-ièmes', fields: [f('-8', 'Nombre complexe z'), n('order', '3', 'Ordre n')] },
  value: { group: 'trigonometry', label: 'Valeur exacte', fields: [f('sin(30) + cos(60)', 'Expression'), UNIT] },
  triangle: { group: 'trigonometry', label: 'Résoudre un triangle', fields: [o('a', 'Côté a'), o('b', 'Côté b'), o('c', 'Côté c'), o('A', 'Angle A (°)'), o('B', 'Angle B (°)'), o('C', 'Angle C (°)')] },
  convert: { group: 'trigonometry', label: 'Convertir un angle', fields: [f('45', 'Angle'), c('unit', 'Donné en', [['deg', 'degrés'], ['rad', 'radians']])] },
  trigsimplify: { group: 'trigonometry', label: 'Simplifier une identité', fields: [f('sin(x)^2 + cos(x)^2', 'Expression')] },
  trigexpand: { group: 'trigonometry', label: 'Développer (angle somme ou double)', fields: [f('sin(2x)', 'Expression')] },
}

/** Vérifie la saisie et la met en forme pour le moteur. */
export function prepareAnalysis(op: string, values: Record<string, string>) {
  const out: Record<string, string> = {}
  for (const field of OPERATIONS[op].fields) {
    const raw = (values[field.key] ?? '').trim()
    const fail = (m: string) => new Error(`${field.label} : ${m}`)
    const expression = (text: string) => {
      try { const [line] = check([`${text} = 0`], ['e', 'i']).equations; return line.slice(0, line.lastIndexOf('=')).trim() }
      catch (e) { throw fail((e as Error).message.replace(/^Équation 1 : /, '')) }
    }
    if (field.kind === 'optional') { out[field.key] = raw ? expression(raw) : ''; continue }
    if (!raw) throw fail('case vide.')
    if (field.kind === 'choice') out[field.key] = raw
    else if (field.kind === 'variable') {
      if (!/^[A-Za-z]$/.test(raw) || raw === 'e' || raw === 'i') throw fail('une seule lettre (ni e ni i).')
      out[field.key] = raw
    } else if (field.kind === 'number') {
      if (!/^\d+$/.test(raw)) throw fail('un entier.')
      out[field.key] = raw
    } else if (/^[+−-]?(∞|inf|oo)$/i.test(raw)) out[field.key] = raw
    else if (field.kind === 'inequality') {
      const parts = raw.replace(/≤/g, '<=').replace(/≥/g, '>=').split(/(<=|>=|<|>)/)
      if (parts.length !== 3 || !parts[0].trim() || !parts[2].trim()) throw fail('écrivez une inégalité, par exemple x^2 < 4.')
      out[field.key] = expression(parts[0]) + parts[1] + expression(parts[2])
    } else if (field.kind === 'equation') {
      try { out[field.key] = check([raw], ['e', 'i']).equations[0] }
      catch (e) { throw fail((e as Error).message.replace(/^Équation 1 : /, '')) }
    } else out[field.key] = expression(raw)
  }
  return out
}

export const analyse = (op: string, values: Record<string, string>) =>
  ask<AnalysisResult>(CALCULUS.includes(OPERATIONS[op].group) ? 'analysis' : 'algebra', { op, values: prepareAnalysis(op, values) })
