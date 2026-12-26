/** Calculatrice scientifique, sans « eval ». */
export type Angle = 'DEG' | 'RAD' | 'GRAD'
export type Format = 'NORM' | 'SCI' | 'ING'

const fail = (message = 'Calcul non compris'): never => { throw new Error(message) }
const factorial = (n: number) => {
  if (!Number.isInteger(n) || n < 0) fail('n! demande un entier positif ou nul')
  if (n > 170) fail('Résultat trop grand')
  let r = 1
  for (let k = 2; k <= n; k++) r *= k
  return r
}
const choose = (n: number, k: number, ordered: boolean) => {
  if (![n, k].every((v) => Number.isInteger(v) && v >= 0) || k > n) fail('Il faut des entiers avec 0 ≤ r ≤ n')
  if (n > 10000) fail('n est trop grand')
  let r = 1
  for (let i = 1; i <= (ordered ? k : Math.min(k, n - k)); i++) r = ordered ? r * (n - i + 1) : (r * (n - i + 1)) / i
  return ordered ? r : Math.round(r)
}
/** Une différence négligeable devant ses termes est un zéro (0,1 + 0,2 − 0,3). */
const add = (a: number, b: number) => (Math.abs(a + b) < 1e-12 * Math.max(Math.abs(a), Math.abs(b)) ? 0 : a + b)
const root = (n: number, v: number) => (v < 0 && Number.isInteger(n) && Math.abs(n % 2) === 1 ? -((-v) ** (1 / n)) : v ** (1 / n))

export function calculate(source: string, angle: Angle = 'DEG', ans = 0): number {
  const src = source.replace(/(\d),(\d)/g, '$1.$2').replace(/ˣ√/g, ' root ').replace(/∛/g, ' cbrt ').replace(/√/g, ' sqrt ')
    .replace(/π/g, ' pi ').replace(/²/g, '^2').replace(/³/g, '^3').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-')
  // « ᴇ » (touche EXP) fait partie du nombre : 1÷2ᴇ3 vaut 1/2000.
  const tokens: string[] = (src.match(/(\d+(\.\d*)?|\.\d+)(ᴇ-?\d+)?|[A-Za-z]+|\S/g) ?? []).map((t) => t.toLowerCase())
  let i = 0
  const k = angle === 'DEG' ? Math.PI / 180 : angle === 'GRAD' ? Math.PI / 200 : 1
  const snap = (v: number) => (Math.abs(v) < 1e-12 ? 0 : v)
  const functions: Record<string, (v: number) => number> = {
    sin: (v) => snap(Math.sin(v * k)), cos: (v) => snap(Math.cos(v * k)),
    tan: (v) => (Math.abs(Math.cos(v * k)) < 1e-12 ? fail('tan n’est pas définie pour cet angle') : snap(Math.tan(v * k))),
    asin: (v) => Math.asin(v) / k, acos: (v) => Math.acos(v) / k, atan: (v) => Math.atan(v) / k,
    sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, asinh: Math.asinh, acosh: Math.acosh, atanh: Math.atanh,
    sqrt: Math.sqrt, cbrt: Math.cbrt, ln: Math.log, log: Math.log10, exp: Math.exp, abs: Math.abs,
  }
  function atom(): number {
    const t = tokens[i++] ?? fail()
    if (/^[\d.]/.test(t)) { const n = +t.replace('ᴇ', 'e'); return Number.isFinite(n) ? n : fail() }
    if (t === 'pi') return Math.PI
    if (t === 'e') return Math.E
    if (t === 'ans') return ans
    // La puissance qui suit les parenthèses porte sur le résultat : sin(30)² = 0,25.
    if (functions[t]) return functions[t](tokens[i] === '(' ? atom() : power())
    if (t !== '(') return fail()
    const v = sum()
    // La parenthèse finale peut être omise, comme sur une calculatrice.
    if (i < tokens.length && tokens[i++] !== ')') fail()
    return v
  }
  function postfix(): number {
    let v = atom()
    while (tokens[i] === '!' || tokens[i] === '%') v = tokens[i++] === '!' ? factorial(v) : v / 100
    return v
  }
  function power(): number {
    const base = postfix()
    if (tokens[i] === 'root') { i++; return root(base, unary()) }
    if (tokens[i] !== '^') return base
    i++
    return base ** unary()
  }
  function unary(): number {
    if (tokens[i] === '-') { i++; return -unary() }
    if (tokens[i] === '+') { i++; return unary() }
    return power()
  }
  function combination(): number {
    let v = unary()
    while (tokens[i] === 'ncr' || tokens[i] === 'npr') { const ordered = tokens[i++] === 'npr'; v = choose(v, unary(), ordered) }
    return v
  }
  function term(): number {
    let v = combination()
    for (;;) {
      if (tokens[i] === '*') { i++; v *= combination() }
      else if (tokens[i] === '/') { i++; v /= combination() }
      else if (i < tokens.length && /^([a-z]|\()/.test(tokens[i]) && !['ncr', 'npr', 'root'].includes(tokens[i])) v *= combination() // « 2π »
      else return v
    }
  }
  function sum(): number {
    let v = term()
    while (tokens[i] === '+' || tokens[i] === '-') v = tokens[i++] === '+' ? add(v, term()) : add(v, -term())
    return v
  }
  const result = sum()
  if (i !== tokens.length) fail()
  if (!Number.isFinite(result)) fail('Résultat impossible ou trop grand')
  return +result.toPrecision(12)
}

export function show(v: number, format: Format = 'NORM') {
  if (v === 0) return '0'
  let text: string
  if (format === 'SCI') text = v.toExponential(9).replace(/\.?0+e/, 'e')
  else if (format === 'ING') {
    // Exposant multiple de 3, comme les préfixes k, M, G.
    let exp = Math.floor(Math.log10(Math.abs(v)) / 3) * 3
    let m = +(v / 10 ** exp).toPrecision(10)
    if (Math.abs(m) >= 1000) { m /= 1000; exp += 3 }
    text = `${m}e${exp}`
  } else text = String(v)
  return text.replace('.', ',').replace('e+', 'ᴇ').replace('e', 'ᴇ')
}
