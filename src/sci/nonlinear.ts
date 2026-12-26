import { ask } from './engine'
import { clean } from './parse'

const FUNCTIONS = ['asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'sin', 'cos', 'tan', 'sqrt', 'exp', 'log', 'ln', 'abs', 'pi']

/** Contrôle l'écriture et reconnaît les inconnues avant d'envoyer au moteur. */
export function check(lines: string[], constants: string[]) {
  const variables: string[] = []
  const equations = lines.map((line, i) => {
    const s = clean(line).trim()
    const where = `Équation ${i + 1} : `
    if (s.split('=').length !== 2 || s.split('=').some((x) => !x.trim())) throw new Error(where + 'écrivez une égalité.')
    // Seuls ces caractères passent : pas de « _ » ni de point hors d'un nombre.
    if (!/^[0-9A-Za-z+\-*/^().=! ]+$/.test(s) || /\.(?!\d)/.test(s)) throw new Error(where + 'caractère non accepté.')
    for (const word of s.match(/[A-Za-z]+\d*/g) ?? []) {
      let rest = word
      while (rest) {
        const f = FUNCTIONS.find((name) => rest.startsWith(name))
        if (f) { rest = rest.slice(f.length); continue }
        const v = rest.match(/^[A-Za-z]\d*/)![0]
        if (!variables.includes(v) && !constants.includes(v)) variables.push(v)
        rest = rest.slice(v.length)
      }
    }
    return s
  })
  return { equations, variables }
}

export function prepare(lines: string[]) {
  const { equations, variables } = check(lines, ['e'])
  if (!variables.length) throw new Error('Aucune inconnue trouvée.')
  if (variables.length > 5) throw new Error(`Trop d’inconnues (${variables.join(', ')}) : 5 au maximum.`)
  if (variables.length !== equations.length) throw new Error(`${equations.length} équations pour ${variables.length} inconnue(s) : il en faut autant.`)
  return { equations, variables }
}

export interface Nonlinear {
  starts: number
  equations: string[]
  jacobian: string[][]
  solutions: { x: number[]; residual: number; trace: { k: number; x: number[]; error: number }[] }[]
}

export async function solveNonlinear(lines: string[], guess?: number[]) {
  const input = prepare(lines)
  return { ...(await ask<Nonlinear>('nonlinear', { ...input, guess })), variables: input.variables }
}
