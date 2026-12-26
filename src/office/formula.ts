/** Calcul des formules courantes, avec les noms anglais enregistrés dans les fichiers XLSX. */
export type Value = number | string | boolean
export class Unsupported extends Error {}
export type Lookup = (sheet: string | undefined, col: number, row: number) => Value | null

const TOKEN = /\s*(?:(\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|"((?:[^"]|"")*)"|((?:'(?:[^']|'')+'|[\p{L}_][\p{L}\p{N}_.]*)!)?\$?([A-Z]{1,3})\$?(\d+)(?![\p{L}\p{N}_(])|([A-Z][A-Z0-9.]*)\s*\(|(TRUE|FALSE)\b|(<>|<=|>=|[-+*/^&=<>(),:%;]))/uy

type Token = { n: number } | { s: string } | { ref: [string | undefined, number, number] } | { fn: string } | { b: boolean } | { op: string }

function tokenize(f: string): Token[] {
  const out: Token[] = []
  TOKEN.lastIndex = 0
  const src = f.trimEnd()
  while (TOKEN.lastIndex < src.length) {
    const m = TOKEN.exec(src)
    if (!m) throw new Unsupported(f)
    if (m[1] !== undefined) out.push({ n: +m[1] })
    else if (m[2] !== undefined) out.push({ s: m[2].replace(/""/g, '"') })
    else if (m[4]) {
      const sheet = m[3]?.slice(0, -1).replace(/^'|'$/g, '').replace(/''/g, "'")
      out.push({ ref: [sheet, [...m[4]].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1, +m[5] - 1] })
    } else if (m[6]) out.push({ fn: m[6] })
    else if (m[7]) out.push({ b: m[7] === 'TRUE' })
    else out.push({ op: m[8] })
  }
  return out
}

type Arg = Value | null | (Value | null)[]
const num = (v: Arg): number => {
  if (Array.isArray(v)) throw new Unsupported('plage')
  if (v === null || v === '') return 0
  const n = Number(v)
  if (!Number.isFinite(n)) throw new Unsupported('texte utilisé comme nombre')
  return n
}
/** Les fonctions statistiques ignorent le texte et les cellules vides des plages. */
const numbers = (args: Arg[]) => args.flatMap((a) => (Array.isArray(a) ? a.filter((v): v is number => typeof v === 'number') : [num(a)]))

const FUNCTIONS: Record<string, (a: Arg[]) => Value> = {
  SUM: (a) => numbers(a).reduce((s, v) => s + v, 0),
  PRODUCT: (a) => numbers(a).reduce((s, v) => s * v, 1),
  AVERAGE: (a) => { const n = numbers(a); if (!n.length) throw new Unsupported('#DIV/0!'); return n.reduce((s, v) => s + v, 0) / n.length },
  MIN: (a) => (numbers(a).length ? Math.min(...numbers(a)) : 0),
  MAX: (a) => (numbers(a).length ? Math.max(...numbers(a)) : 0),
  COUNT: (a) => numbers(a).length,
  ABS: ([x]) => Math.abs(num(x)),
  SQRT: ([x]) => Math.sqrt(num(x)),
  EXP: ([x]) => Math.exp(num(x)),
  LN: ([x]) => Math.log(num(x)),
  LOG10: ([x]) => Math.log10(num(x)),
  SIN: ([x]) => Math.sin(num(x)), COS: ([x]) => Math.cos(num(x)), TAN: ([x]) => Math.tan(num(x)),
  ASIN: ([x]) => Math.asin(num(x)), ACOS: ([x]) => Math.acos(num(x)), ATAN: ([x]) => Math.atan(num(x)),
  RADIANS: ([x]) => (num(x) * Math.PI) / 180,
  DEGREES: ([x]) => (num(x) * 180) / Math.PI,
  PI: () => Math.PI,
  POWER: ([x, y]) => num(x) ** num(y),
  ROUND: ([x, d]) => { const k = 10 ** num(d ?? 0); return (Math.sign(num(x)) * Math.round(Math.abs(num(x)) * k + 1e-9)) / k },
}

export function evaluate(formula: string, lookup: Lookup): Value {
  const t = tokenize(formula)
  let i = 0
  const isOp = (...ops: string[]) => { const x = t[i]; return x && 'op' in x && ops.includes(x.op) ? x.op : undefined }
  const expect = (op: string) => { if (!isOp(op)) throw new Unsupported(formula); i++ }

  function primary(): Arg {
    const x = t[i++]
    if (!x) throw new Unsupported(formula)
    if ('n' in x) return x.n
    if ('s' in x) return x.s
    if ('b' in x) return x.b
    if ('ref' in x) {
      const [sheet, c, r] = x.ref
      if (!isOp(':')) return lookup(sheet, c, r)
      i++
      const end = t[i++]
      if (!end || !('ref' in end)) throw new Unsupported(formula)
      const [, c2, r2] = end.ref
      if ((Math.abs(c2 - c) + 1) * (Math.abs(r2 - r) + 1) > 100_000) throw new Unsupported('plage trop grande')
      const out: (Value | null)[] = []
      for (let y = Math.min(r, r2); y <= Math.max(r, r2); y++) for (let z = Math.min(c, c2); z <= Math.max(c, c2); z++) out.push(lookup(sheet, z, y))
      return out
    }
    if ('fn' in x) {
      // IF n'évalue que la branche choisie.
      if (x.fn === 'IF') {
        const yes = num(comparison()) !== 0
        expect(',')
        const skip = () => { let depth = 0; while (t[i]) { const y = t[i]; if ('fn' in y || ('op' in y && y.op === '(')) depth++; else if ('op' in y && y.op === ')') { if (!depth) return; depth-- } else if ('op' in y && y.op === ',' && !depth) return; i++ } }
        let result: Arg = yes
        if (yes) result = comparison(); else skip()
        if (isOp(',')) { i++; if (yes) skip(); else result = comparison() }
        expect(')')
        return result
      }
      const fn = FUNCTIONS[x.fn]
      if (!fn) throw new Unsupported(x.fn)
      const args: Arg[] = []
      if (!isOp(')')) do args.push(comparison()); while (isOp(',') && ++i)
      expect(')')
      const v = fn(args)
      if (typeof v === 'number' && !Number.isFinite(v)) throw new Unsupported('#NUM!')
      return v
    }
    if (x.op === '(') { const v = comparison(); expect(')'); return v }
    throw new Unsupported(formula)
  }
  function postfix(): Arg { let v = primary(); while (isOp('%')) { i++; v = num(v) / 100 } return v }
  function unary(): Arg { const op = isOp('-', '+'); if (!op) return postfix(); i++; const v = unary(); return op === '-' ? -num(v) : num(v) }
  function power(): Arg { let v = unary(); while (isOp('^')) { i++; v = num(v) ** num(unary()) } return v }
  function term(): Arg {
    let v = power(), op
    while ((op = isOp('*', '/'))) {
      i++
      const b = num(power())
      if (op === '/' && b === 0) throw new Unsupported('#DIV/0!')
      v = op === '*' ? num(v) * b : num(v) / b
    }
    return v
  }
  function sum(): Arg { let v = term(), op; while ((op = isOp('+', '-'))) { i++; const b = num(term()); v = op === '+' ? num(v) + b : num(v) - b } return v }
  function concat(): Arg { let v = sum(); while (isOp('&')) { i++; v = String(v ?? '') + String(sum() ?? '') } return v }
  function comparison(): Arg {
    let v = concat(), op
    while ((op = isOp('=', '<>', '<', '>', '<=', '>='))) {
      i++
      const b = concat()
      const [x, y] = typeof v === 'string' || typeof b === 'string' ? [String(v ?? '').toLowerCase(), String(b ?? '').toLowerCase()] : [num(v), num(b)]
      v = op === '=' ? x === y : op === '<>' ? x !== y : op === '<' ? x < y : op === '>' ? x > y : op === '<=' ? x <= y : x >= y
    }
    return v
  }

  const result = comparison()
  if (i !== t.length || Array.isArray(result)) throw new Unsupported(formula)
  return result ?? 0
}
