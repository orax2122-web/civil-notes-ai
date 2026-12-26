/** Fractions exactes : aucun arrondi dans la résolution des systèmes linéaires. */
export interface Rat { n: bigint; d: bigint }

const abs = (a: bigint) => (a < 0n ? -a : a)
const gcd = (a: bigint, b: bigint): bigint => { while (b) [a, b] = [b, a % b]; return a }

export function rat(n: bigint, d = 1n): Rat {
  if (d === 0n) throw new Error('Division par zéro.')
  if (d < 0n) { n = -n; d = -d }
  const g = gcd(abs(n), d) || 1n
  return { n: n / g, d: d / g }
}
export const ZERO = rat(0n), ONE = rat(1n)
export function fromDecimal(text: string): Rat {
  const [i, f = ''] = text.split('.')
  if (i.length + f.length > 30) throw new Error(`Nombre trop long : ${text}`)
  return rat(BigInt((i || '0') + f), 10n ** BigInt(f.length))
}
export const add = (a: Rat, b: Rat) => rat(a.n * b.d + b.n * a.d, a.d * b.d)
export const sub = (a: Rat, b: Rat) => rat(a.n * b.d - b.n * a.d, a.d * b.d)
export const mul = (a: Rat, b: Rat) => rat(a.n * b.n, a.d * b.d)
export const div = (a: Rat, b: Rat) => rat(a.n * b.d, a.d * b.n)
export const neg = (a: Rat) => ({ n: -a.n, d: a.d })
export const isZero = (a: Rat) => a.n === 0n
export const isOne = (a: Rat) => a.n === 1n && a.d === 1n
export const equal = (a: Rat, b: Rat) => a.n === b.n && a.d === b.d
export const text = (a: Rat) => (a.d === 1n ? `${a.n}` : `${a.n}/${a.d}`).replace('-', '−')
export const toNumber = (a: Rat) => Number(a.n) / Number(a.d)
/** Valeur approchée, seulement quand l'écriture exacte est une fraction. */
export const approx = (a: Rat) => (a.d === 1n ? '' : toNumber(a).toLocaleString('fr-FR', { maximumSignificantDigits: 8 }).replace('-', '−'))
