/** Formulaires de l'analyse : champs de chaque opération et contrôle de la saisie. */
import { ask } from './engine'
import type { Step } from './linear'
import { check } from './nonlinear'

export type Group = 'derivatives' | 'integrals' | 'limits'
export interface Field { key: string; label: string; value: string; kind?: 'variable' | 'number' | 'equation' | 'side' }
export interface Operation { group: Group; label: string; fields: Field[] }
export interface AnalysisResult { summary: string; method: string; formula: string; steps: Step[]; results: string[]; checks: string[]; note: string; detailed: boolean }

const f = (value: string, label = 'Fonction f'): Field => ({ key: 'f', label, value })
const v = (key: string, value: string, label = 'Variable'): Field => ({ key, label, value, kind: 'variable' })
const t = (key: string, value: string, label: string): Field => ({ key, label, value })
const n = (key: string, value: string, label: string): Field => ({ key, label, value, kind: 'number' })

export const OPERATIONS: Record<string, Operation> = {
  derive: { group: 'derivatives', label: 'Dérivée (simple, successive ou partielle)', fields: [f('x^2 * sin(x)'), v('var', 'x'), n('order', '1', 'Ordre')] },
  gradient: { group: 'derivatives', label: 'Toutes les dérivées partielles', fields: [f('x^2 y + y^3')] },
  implicit: { group: 'derivatives', label: 'Dérivation implicite (dy/dx)', fields: [{ key: 'f', label: 'Relation entre x et y', value: 'x^2 + y^2 = 25', kind: 'equation' }] },
  study: { group: 'derivatives', label: 'Points critiques, extrema et variations', fields: [f('x^3 - 3x')] },
  definite: { group: 'integrals', label: 'Intégrale définie ou impropre', fields: [f('x^2'), v('var', 'x'), t('a', '0', 'De'), t('b', '3', 'à (∞ accepté)')] },
  indefinite: { group: 'integrals', label: 'Primitive (intégrale indéfinie)', fields: [f('x * cos(x)'), v('var', 'x')] },
  double: { group: 'integrals', label: 'Intégrale double', fields: [f('x y'), v('var', 'y', 'Variable intérieure'), t('a', '0', 'de'), t('b', 'x', 'à'), v('var2', 'x', 'Variable extérieure'), t('c', '0', 'de'), t('d', '1', 'à')] },
  triple: { group: 'integrals', label: 'Intégrale triple', fields: [f('1'), v('var', 'z', 'Variable intérieure'), t('a', '0', 'de'), t('b', '1', 'à'), v('var2', 'y', 'Variable du milieu'), t('c', '0', 'de'), t('d', '2', 'à'), v('var3', 'x', 'Variable extérieure'), t('g', '0', 'de'), t('h', '3', 'à')] },
  limit: { group: 'limits', label: 'Limite', fields: [f('sin(x)/x'), v('var', 'x'), t('point', '0', 'en (∞ accepté)'), { key: 'side', label: 'Côté', value: 'both', kind: 'side' }] },
  taylor: { group: 'limits', label: 'Développement limité (Taylor)', fields: [f('exp(x)'), v('var', 'x'), t('point', '0', 'au point'), n('order', '4', 'Ordre')] },
  series: { group: 'limits', label: 'Somme de suite ou de série', fields: [f('1/n^2', 'Terme général'), v('var', 'n', 'Indice'), t('a', '1', 'de'), t('b', '∞', 'à (∞ accepté)')] },
}

/** Vérifie la saisie et la met en forme pour le moteur. */
export function prepareAnalysis(op: string, values: Record<string, string>) {
  const out: Record<string, string> = {}
  for (const field of OPERATIONS[op].fields) {
    const raw = (values[field.key] ?? '').trim()
    const fail = (m: string) => new Error(`${field.label} : ${m}`)
    if (!raw) throw fail('case vide.')
    if (field.kind === 'side') out[field.key] = raw
    else if (field.kind === 'variable') {
      if (!/^[A-Za-z]$/.test(raw) || raw === 'e' || raw === 'i') throw fail('une seule lettre (ni e ni i).')
      out[field.key] = raw
    } else if (field.kind === 'number') {
      if (!/^\d+$/.test(raw)) throw fail('un entier.')
      out[field.key] = raw
    } else if (/^[+−-]?(∞|inf|oo)$/i.test(raw)) out[field.key] = raw
    else {
      const equation = field.kind === 'equation' ? raw : `${raw} = 0`
      try { const [line] = check([equation], ['e', 'i']).equations; out[field.key] = field.kind === 'equation' ? line : line.slice(0, line.lastIndexOf('=')).trim() }
      catch (e) { throw fail((e as Error).message.replace(/^Équation 1 : /, '')) }
    }
  }
  return out
}

export const analyse = (op: string, values: Record<string, string>) => ask<AnalysisResult>('analysis', { op, values: prepareAnalysis(op, values) })
