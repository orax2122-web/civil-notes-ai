/** Nombre saisi en français ou en anglais ; `undefined` si vide ou invalide (jamais 0 par défaut). */
export const parseNumber = (s: string) => {
  const t = s.trim().replace(/\s/g, '').replace(',', '.')
  return /^[+-]?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?$/i.test(t) ? +t : undefined
}
export const fmt = (v: number, digits = 4) => (Math.abs(v) < 1e-9 ? 0 : +v.toPrecision(digits)).toLocaleString('fr-FR', { maximumSignificantDigits: digits })

// ---------- Expressions de x (sans « eval ») ----------
const FUNCTIONS: Record<string, (v: number) => number> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  sqrt: Math.sqrt, abs: Math.abs, exp: Math.exp, ln: Math.log, log: Math.log10,
}

export function compile(source: string): (x: number) => number {
  const src = source.toLowerCase().replace(/^\s*(y|f\(x\))\s*=/, '').replace(/(\d),(\d)/g, '$1.$2').replace(/π/g, 'pi').replace(/²/g, '^2').replace(/³/g, '^3').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-')
  const tokens = src.match(/\d+(\.\d+)?|[a-z]+|\S/g) ?? []
  let i = 0
  const fail = () => { throw new Error(`Expression non comprise : « ${source} »`) }
  type F = (x: number) => number
  const startsValue = () => i < tokens.length && /^(\d|[a-z]|\()/.test(tokens[i])
  function atom(): F {
    const t = tokens[i++] ?? fail()
    if (/^\d/.test(t)) { const n = +t; return () => n }
    if (t === 'x') return (x) => x
    if (t === 'pi') return () => Math.PI
    if (t === 'e') return () => Math.E
    if (FUNCTIONS[t]) { const f = FUNCTIONS[t], a = tokens[i] === '(' ? atom() : power(); return (x) => f(a(x)) } // sin(x)^2 = (sin x)²
    if (t === '(') { const v = sum(); if (tokens[i++] !== ')') fail(); return v }
    return fail()
  }
  function power(): F {
    const base = atom()
    if (tokens[i] !== '^') return base
    i++
    const exp = unary()
    return (x) => base(x) ** exp(x)
  }
  function unary(): F {
    if (tokens[i] === '-') { i++; const v = unary(); return (x) => -v(x) }
    if (tokens[i] === '+') { i++; return unary() }
    return power()
  }
  function term(): F {
    let v = unary()
    for (;;) {
      const op = tokens[i] === '*' || tokens[i] === '/' ? tokens[i++] : startsValue() ? '*' : null // « 2x »
      if (!op) return v
      const a = v, b = unary()
      v = op === '*' ? (x) => a(x) * b(x) : (x) => a(x) / b(x)
    }
  }
  function sum(): F {
    let v = term()
    while (tokens[i] === '+' || tokens[i] === '-') {
      const op = tokens[i++], a = v, b = term()
      v = op === '+' ? (x) => a(x) + b(x) : (x) => a(x) - b(x)
    }
    return v
  }
  const result = sum()
  if (i !== tokens.length) fail()
  return result
}

// ---------- Unités (facteur vers l'unité SI) ----------
export const UNITS: Record<string, Record<string, number>> = {
  'Longueur': { mm: 0.001, cm: 0.01, m: 1, km: 1000, in: 0.0254, ft: 0.3048 },
  'Aire': { 'mm²': 1e-6, 'cm²': 1e-4, 'm²': 1, ha: 1e4, 'in²': 0.00064516, 'ft²': 0.09290304 },
  'Volume': { 'cm³': 1e-6, L: 0.001, 'm³': 1, 'ft³': 0.028316846592 },
  'Moment d’inertie': { 'mm⁴': 1e-12, 'cm⁴': 1e-8, 'm⁴': 1, 'in⁴': 4.162314256e-7 },
  'Masse': { g: 0.001, kg: 1, t: 1000, lb: 0.45359237 },
  'Force': { N: 1, daN: 10, kN: 1000, MN: 1e6, kgf: 9.80665, lbf: 4.4482216152605, kip: 4448.2216152605 },
  'Charge répartie': { 'N/m': 1, 'kN/m': 1000, 'N/mm': 1000, 'lbf/ft': 14.593902937, 'kip/ft': 14593.902937 },
  'Moment': { 'N·m': 1, 'kN·m': 1000, 'N·mm': 0.001, 'lbf·ft': 1.3558179483, 'kip·ft': 1355.8179483 },
  'Contrainte / pression': { Pa: 1, kPa: 1000, MPa: 1e6, GPa: 1e9, 'N/mm²': 1e6, bar: 1e5, atm: 101325, psi: 6894.757293, ksi: 6894757.293 },
  'Énergie': { J: 1, kJ: 1000, kWh: 3.6e6, cal: 4.184 },
  'Puissance': { W: 1, kW: 1000, ch: 735.49875, hp: 745.699872 },
  'Angle': { '°': Math.PI / 180, rad: 1, grad: Math.PI / 200 },
  'Température': { '°C': 1, '°F': 1, K: 1 },
}
export function convert(category: string, value: number, from: string, to: string) {
  if (category === 'Température') {
    const c = from === '°F' ? ((value - 32) * 5) / 9 : from === 'K' ? value - 273.15 : value
    return to === '°F' ? (c * 9) / 5 + 32 : to === 'K' ? c + 273.15 : c
  }
  return (value * UNITS[category][from]) / UNITS[category][to]
}

// ---------- Poutres isostatiques (kN, m) ----------
export type Load =
  | { kind: 'point'; value: number; a: number }
  | { kind: 'uniform'; value: number; a: number; b: number }
  | { kind: 'moment'; value: number; a: number }
export interface Beam { type: 'simple' | 'cantilever'; L: number; loads: Load[]; E?: number; I?: number }

export function solveBeam(beam: Beam) {
  const { L, loads, type } = beam
  if (!(L > 0)) throw new Error('Donnée insuffisante : la portée L doit être positive.')
  if (!loads.length) throw new Error('Donnée insuffisante : ajoutez au moins une charge.')
  for (const l of loads) {
    const end = l.kind === 'uniform' ? l.b : l.a
    if (![l.value, l.a, end].every(Number.isFinite)) throw new Error('Donnée insuffisante : complétez toutes les charges.')
    if (l.a < 0 || end > L || (l.kind === 'uniform' && l.b <= l.a)) throw new Error(`Une charge sort de la poutre (0 à ${fmt(L)} m).`)
  }
  let F = 0, Fa = 0, M0 = 0 // somme des forces, de leurs moments en A, des couples appliqués
  for (const l of loads) {
    if (l.kind === 'point') { F += l.value; Fa += l.value * l.a }
    else if (l.kind === 'uniform') { const R = l.value * (l.b - l.a); F += R; Fa += (R * (l.a + l.b)) / 2 }
    else M0 += l.value
  }
  const RB = type === 'simple' ? (Fa - M0) / L : 0
  const RA = F - RB
  const MA = type === 'cantilever' ? Fa - M0 : 0

  const shear = (x: number) => loads.reduce((v, l) =>
    l.kind === 'point' ? v - (x > l.a ? l.value : 0) : l.kind === 'uniform' ? v - l.value * Math.max(0, Math.min(x, l.b) - l.a) : v, RA)
  const moment = (x: number) => loads.reduce((m, l) => {
    if (l.kind === 'point') return m - l.value * Math.max(0, x - l.a)
    if (l.kind === 'moment') return m - (x > l.a ? l.value : 0)
    const len = Math.max(0, Math.min(x, l.b) - l.a)
    return m - l.value * len * (x - l.a - len / 2)
  }, RA * x - MA)

  // Points d'étude : grille fine, abords des charges, et points d'effort tranchant nul.
  const eps = L * 1e-9
  const xs = Array.from({ length: 2001 }, (_, i) => (L * i) / 2000)
  for (const l of loads) for (const p of l.kind === 'uniform' ? [l.a, l.b] : [l.a]) xs.push(Math.max(0, p - eps), Math.min(L, p + eps))
  xs.sort((a, b) => a - b)
  for (let i = 1, n = xs.length; i < n; i++) {
    const v0 = shear(xs[i - 1]), v1 = shear(xs[i])
    if (v0 * v1 < 0) xs.push(xs[i - 1] + ((xs[i] - xs[i - 1]) * v0) / (v0 - v1))
  }
  xs.sort((a, b) => a - b)
  const points = xs.map((x) => ({ x, V: shear(x <= 0 ? eps : x >= L ? L - eps : x), M: moment(x <= 0 ? eps : x >= L ? L - eps : x) }))
  const extreme = (key: 'V' | 'M') => points.reduce((best, p) => (Math.abs(p[key]) > Math.abs(best[key]) + 1e-9 ? p : best), points[0])

  // Flèche par double intégration de M/EI (seulement si E et I sont fournis).
  let deflection: number[] | undefined
  if (beam.E && beam.I && beam.E > 0 && beam.I > 0) {
    const EI = beam.E * beam.I * 0.01 // GPa × cm⁴ → kN·m²
    let slope = 0, v = 0
    deflection = points.map((p, i) => {
      if (i) {
        const q = points[i - 1], h = p.x - q.x, ds = ((q.M + p.M) / 2 / EI) * h
        v += (slope + ds / 2) * h; slope += ds
      }
      return v
    })
    if (type === 'simple') { const end = deflection[deflection.length - 1]; deflection = deflection.map((d, i) => d - (end * points[i].x) / L) }
  }
  let fmax: { x: number; value: number } | undefined
  deflection?.forEach((d, i) => { if (!fmax || Math.abs(d) > Math.abs(fmax.value)) fmax = { x: points[i].x, value: d } })
  return { RA, RB, MA, points, Vmax: extreme('V'), Mmax: extreme('M'), deflection, fmax, F, Fa, M0 }
}
export type Solution = ReturnType<typeof solveBeam>

/** Note de calcul : données, formules, substitutions, résultats. */
export function beamReport(beam: Beam, s: Solution) {
  const { L, loads, type } = beam
  const data = loads.map((l, i) => l.kind === 'point' ? `  P${i + 1} = ${fmt(l.value)} kN à x = ${fmt(l.a)} m`
    : l.kind === 'uniform' ? `  q${i + 1} = ${fmt(l.value)} kN/m de x = ${fmt(l.a)} à ${fmt(l.b)} m`
    : `  C${i + 1} = ${fmt(l.value)} kN·m à x = ${fmt(l.a)} m`)
  const forces = loads.flatMap((l) => (l.kind === 'point' ? [fmt(l.value)] : l.kind === 'uniform' ? [`${fmt(l.value)}×${fmt(l.b - l.a)}`] : []))
  const moments = loads.flatMap((l) => (l.kind === 'point' ? [`${fmt(l.value)}×${fmt(l.a)}`] : l.kind === 'uniform' ? [`${fmt(l.value)}×${fmt(l.b - l.a)}×${fmt((l.a + l.b) / 2)}`] : []))
  const sumF = forces.join(' + ') || '0', sumM = moments.join(' + ') || '0'
  const lines = [
    `POUTRE ${type === 'simple' ? 'SUR DEUX APPUIS' : 'ENCASTRÉE EN A (console)'} – L = ${fmt(L)} m`,
    'Données (charges positives vers le bas, couples positifs antihoraires) :', ...data,
    'Formules et substitutions :',
    ...(type === 'simple' ? [
      `  ΣM/A = 0 :  RB = (ΣF·a − ΣC) / L = (${sumM} − (${fmt(s.M0)})) / ${fmt(L)}`,
      `  ΣFy = 0 :  RA = ΣF − RB = (${sumF}) − (${fmt(s.RB)})`,
    ] : [
      `  ΣFy = 0 :  RA = ΣF = ${sumF}`,
      `  ΣM/A = 0 :  MA = ΣF·a − ΣC = ${sumM} − (${fmt(s.M0)})`,
    ]),
    'Résultats :',
    ...(type === 'simple' ? [`  RA = ${fmt(s.RA)} kN ;  RB = ${fmt(s.RB)} kN`] : [`  RA = ${fmt(s.RA)} kN ;  MA = ${fmt(s.MA)} kN·m`]),
    `  |V| max : ${fmt(s.Vmax.V)} kN à x = ${fmt(s.Vmax.x, 3)} m`,
    `  |M| max : ${fmt(s.Mmax.M)} kN·m à x = ${fmt(s.Mmax.x, 3)} m`,
    s.fmax ? `  Flèche max : ${fmt(s.fmax.value * 1000)} mm à x = ${fmt(s.fmax.x, 3)} m (E = ${fmt(beam.E!)} GPa, I = ${fmt(beam.I!)} cm⁴)`
      : '  Flèche : non calculée (E et I non fournis).',
    'Hypothèses : élasticité linéaire, petites déformations, poids propre non compté sauf s’il est saisi.',
  ]
  return lines.join('\n')
}
