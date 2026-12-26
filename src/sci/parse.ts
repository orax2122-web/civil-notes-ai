/** Lit une équation linéaire écrite naturellement : « 2x + 3y = 12 », « (x − 1)/3 + y = 2,5 ». */
import { ONE, ZERO, add, div, fromDecimal, isZero, mul, neg, rat, type Rat } from './rational'

/** Forme linéaire : somme des coefficients × variables + constante. */
export interface Linear { c: Map<string, Rat>; k: Rat }
export interface Equation { coefficients: Map<string, Rat>; constant: Rat; left: Linear; right: Linear }

export class NotLinear extends Error {}
const constant = (k: Rat): Linear => ({ c: new Map(), k })
const scale = (a: Linear, s: Rat): Linear => ({ c: new Map([...a.c].map(([v, x]) => [v, mul(x, s)])), k: mul(a.k, s) })
export function plus(a: Linear, b: Linear): Linear {
  const c = new Map(a.c)
  for (const [v, x] of b.c) c.set(v, add(c.get(v) ?? ZERO, x))
  return { c, k: add(a.k, b.k) }
}
const isConstant = (a: Linear) => [...a.c.values()].every(isZero)

export const clean = (s: string) => s.replace(/(\d),(\d)/g, '$1.$2').replace(/−/g, '-').replace(/[×·]/g, '*').replace(/÷/g, '/')
  .replace(/²/g, '^2').replace(/³/g, '^3').replace(/π/g, 'pi')

function parseSide(source: string, seen: string[]): Linear {
  const tokens = source.match(/\d+(\.\d+)?|\.\d+|[A-Za-z]\d*|\S/g) ?? []
  let i = 0
  const fail = (m = `Écriture non comprise : « ${source.trim()} ».`): never => { throw new Error(m) }
  function base(): Linear {
    const t = tokens[i++] ?? fail()
    if (/^[\d.]/.test(t)) return constant(fromDecimal(t))
    if (t === 'e') throw new NotLinear('La constante e n’est pas une inconnue.')
    if (/^[A-Za-z]/.test(t)) {
      if (!seen.includes(t)) seen.push(t)
      return { c: new Map([[t, ONE]]), k: ZERO }
    }
    if (t !== '(') return fail()
    const v = sum()
    if (tokens[i++] !== ')') fail('Il manque une parenthèse.')
    return v
  }
  function power(): Linear {
    const b = base()
    if (tokens[i] !== '^') return b
    i++
    const e = factor()
    if (!isConstant(e) || e.k.d !== 1n || e.k.n > 20n || e.k.n < -20n) throw new NotLinear('Exposant non linéaire.')
    if (e.k.n === 1n) return b
    if (e.k.n === 0n) return constant(ONE)
    if (!isConstant(b)) throw new NotLinear('Une inconnue est élevée à une puissance.')
    let v = ONE
    for (let n = 0n; n < (e.k.n < 0n ? -e.k.n : e.k.n); n++) v = mul(v, b.k)
    return constant(e.k.n < 0n ? div(ONE, v) : v)
  }
  function factor(): Linear {
    if (tokens[i] === '-') { i++; return scale(factor(), neg(ONE)) }
    if (tokens[i] === '+') { i++; return factor() }
    return power()
  }
  function times(a: Linear, b: Linear): Linear {
    if (isConstant(a)) return scale(b, a.k)
    if (isConstant(b)) return scale(a, b.k)
    throw new NotLinear('Deux inconnues sont multipliées entre elles.')
  }
  function term(): Linear {
    let v = factor()
    for (;;) {
      if (tokens[i] === '*') { i++; v = times(v, factor()) }
      else if (tokens[i] === '/') {
        i++
        const d = factor()
        if (!isConstant(d)) throw new NotLinear('Une inconnue est au dénominateur.')
        v = scale(v, div(ONE, d.k))
      } else if (i < tokens.length && /^([A-Za-z]|\()/.test(tokens[i])) v = times(v, power()) // « 2x », « 3(x+1) »
      else return v
    }
  }
  function sum(): Linear {
    let v = term()
    while (tokens[i] === '+' || tokens[i] === '-') v = tokens[i++] === '+' ? plus(v, term()) : plus(v, scale(term(), rat(-1n)))
    return v
  }
  const result = sum()
  if (i !== tokens.length) fail()
  return result
}

export function parseEquation(source: string, seen: string[] = []): Equation {
  const sides = clean(source).split('=')
  if (sides.length !== 2 || !sides[0].trim() || !sides[1].trim()) throw new Error(`Écrivez une égalité, par exemple 2x + 3y = 12 (reçu : « ${source} »).`)
  if (/sin|cos|tan|log|ln|exp|sqrt|abs|pi|√/i.test(sides.join(' '))) throw new NotLinear('Fonction non linéaire.')
  const left = parseSide(sides[0], seen), right = parseSide(sides[1], seen)
  const all = plus(left, scale(right, neg(ONE)))
  return { coefficients: all.c, constant: neg(all.k), left, right }
}

export function parseSystem(lines: string[]) {
  const variables: string[] = []
  const equations = lines.map((line, i) => {
    if (!line.trim()) throw new Error(`L’équation ${i + 1} est vide.`)
    try { return parseEquation(line, variables) }
    catch (e) {
      const Kind = e instanceof NotLinear ? NotLinear : Error
      throw new Kind(`Équation ${i + 1} : ${(e as Error).message}`)
    }
  })
  if (!variables.length) throw new Error('Aucune inconnue trouvée.')
  if (variables.length > 5) throw new Error(`Trop d’inconnues (${variables.join(', ')}) : 5 au maximum.`)
  return { variables, equations }
}
