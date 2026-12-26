import { ask } from './engine'
import type { Step } from './linear'
import { check } from './nonlinear'

export interface EquationResult {
  variable: string
  type: string
  degree?: number
  method: string
  summary: string
  note: string
  numeric: boolean
  detailed: boolean
  solutions: { exact: string; approx: string; multiplicity: number }[]
  general: string[]
  excluded: string[]
  steps: Step[]
  checks: string[]
}

/** Une équation, une inconnue ; « e » et « i » sont les constantes usuelles. */
export function prepareEquation(source: string) {
  const { equations, variables } = check([source], ['e', 'i'])
  if (!variables.length) throw new Error('Aucune inconnue trouvée.')
  if (variables.length > 1) throw new Error(`Plusieurs inconnues (${variables.join(', ')}) : utilisez l’onglet Systèmes d’équations.`)
  return { equation: equations[0], variable: variables[0] }
}

export const solveEquation = (source: string, domain: 'real' | 'complex', low: number, high: number) =>
  ask<EquationResult>('equation', { ...prepareEquation(source), domain, low, high })
