/** Béton armé : sections rectangulaires selon la norme choisie. Unités : mm, mm², MPa, kN, kN·m. */
import type { Step } from './linear'
import type { AnalysisResult } from './analysis'

export type Norm = 'ec' | 'csa' | 'aci' | 'bael'
export const NORMS: Record<Norm, { label: string; edition: string }> = {
  ec: { label: 'Eurocodes', edition: 'EN 1990 et EN 1992-1-1:2004, valeurs recommandées (l’annexe nationale peut les changer ; la version 2023 n’est pas appliquée)' },
  csa: { label: 'CSA (Canada)', edition: 'CSA A23.3 (méthode simplifiée à l’effort tranchant) et combinaisons du CNBC' },
  aci: { label: 'ACI (États-Unis)', edition: 'ACI 318-19, unités SI, et combinaisons ASCE 7 (ACI 318-25 n’est pas appliqué)' },
  bael: { label: 'BAEL (France)', edition: 'BAEL 91 modifié 99' },
}
export type Op = 'loads' | 'design' | 'capacity' | 'shear' | 'column'
export const OPS: Record<Op, string> = {
  loads: 'Combinaisons de charges',
  design: 'Flexion : calculer les aciers',
  capacity: 'Flexion : moment résistant d’une section',
  shear: 'Effort tranchant et étriers',
  column: 'Poteau en compression centrée',
}
export interface Field { key: string; label: string; example: number; optional?: boolean }

const concrete = (n: Norm): Field => ({ key: 'fc', label: n === 'ec' ? 'Béton fck (MPa)' : n === 'bael' ? 'Béton fc28 (MPa)' : 'Béton f′c (MPa)', example: n === 'bael' ? 25 : 30 })
const steel = (n: Norm, key = 'fy', what = 'Acier'): Field => ({ key, label: `${what} ${n === 'ec' ? 'fyk' : n === 'bael' ? 'fe' : 'fy'} (MPa)`, example: n === 'csa' ? 400 : n === 'aci' ? 420 : 500 })
const num = (key: string, label: string, example: number, optional?: boolean): Field => ({ key, label, example, optional })
const beam = [num('b', 'Largeur b (mm)', 300), num('h', 'Hauteur h (mm)', 550), num('d', 'Hauteur utile d (mm)', 500)]

export function fieldsFor(op: Op, n: Norm): Field[] {
  const M = n === 'ec' ? 'MEd' : 'Mu'
  const V = n === 'ec' ? 'VEd' : n === 'csa' ? 'Vf' : 'Vu'
  if (op === 'loads') return [num('G', 'Charge permanente G', 20), num('Q', 'Charge d’exploitation Q', 10)]
  if (op === 'design') return [...beam, concrete(n), steel(n), num('M', `Moment ultime ${M} (kN·m)`, 200)]
  if (op === 'capacity') return [...beam, concrete(n), steel(n), num('As', 'Acier tendu As (mm²)', 1200)]
  if (op === 'shear') return [...beam, concrete(n), steel(n, 'fyw', 'Étriers'), num('As', 'Acier tendu As (mm²)', 1200), num('Av', 'Aire d’un cours d’étriers (mm²)', 157), num('V', `Effort tranchant ${V} (kN)`, 180)]
  const column = [num('b', 'Largeur b (mm)', 300), num('h', 'Profondeur h (mm)', 400), concrete(n), steel(n), num('As', 'Acier longitudinal (mm²)', 1600), num('N', 'Effort normal à reprendre (kN)', 1500, true)]
  return n === 'bael' ? [...column, num('lf', 'Longueur de flambement lf (mm)', 3000)] : column
}

export function factorsFor(n: Norm): Field[] {
  if (n === 'ec') return [num('gc', 'γc (béton)', 1.5), num('gs', 'γs (acier)', 1.15), num('acc', 'αcc', 1), num('cot', 'cot θ des bielles (1 à 2,5)', 2.5)]
  if (n === 'bael') return [num('gb', 'γb (béton)', 1.5), num('gs', 'γs (acier)', 1.15), num('theta', 'θ (durée des charges)', 1), num('harmful', 'Fissuration préjudiciable (0 non, 1 oui)', 0)]
  if (n === 'csa') return [num('pc', 'φc (béton)', 0.65), num('ps', 'φs (acier)', 0.85)]
  return [num('pf', 'φ flexion', 0.9), num('pv', 'φ effort tranchant', 0.75), num('pn', 'φ compression', 0.65)]
}

const fmt = (x: number, digits = 1) => Number(x.toFixed(digits)).toLocaleString('fr-CA', { maximumFractionDigits: digits }).replace(/\u202f|\u00a0/g, ' ')
const step = (title: string, ...lines: string[]): Step => ({ title, lines })

/** Lit les cases : nombres positifs, virgule acceptée. */
export function read(fields: Field[], values: Record<string, string>, fallback = false) {
  const out: Record<string, number> = {}
  for (const f of fields) {
    const raw = (values[f.key] ?? '').trim().replace(/\s/g, '').replace(',', '.')
    if (!raw) {
      if (fallback) out[f.key] = f.example
      else if (f.optional) out[f.key] = 0
      else throw new Error(`${f.label} : case vide.`)
      continue
    }
    const x = Number(raw)
    const zeroAllowed = f.key === 'harmful' || f.key === 'Q' || f.key === 'G' || f.optional
    if (!Number.isFinite(x) || x < 0 || (x === 0 && !zeroAllowed)) throw new Error(`${f.label} : entrez un nombre positif.`)
    out[f.key] = x
  }
  return out
}

interface Out { summary: string; steps: Step[]; results: string[]; checks: string[]; formula: string; warnings?: string[] }

function loads(n: Norm, v: Record<string, number>): Out {
  const { G, Q } = v
  const cases: [string, number][] = n === 'csa' ? [['1,4 D', 1.4 * G], ['1,25 D + 1,5 L', 1.25 * G + 1.5 * Q]]
    : n === 'aci' ? [['1,4 D', 1.4 * G], ['1,2 D + 1,6 L', 1.2 * G + 1.6 * Q]]
      : [['1,35 G + 1,5 Q', 1.35 * G + 1.5 * Q]]
  const max = Math.max(...cases.map((c) => c[1]))
  const service = n === 'csa' || n === 'aci' ? 'Service D + L' : 'ELS G + Q'
  return {
    summary: `Charge ultime : ${fmt(max, 2)}`,
    formula: 'On retient la combinaison la plus défavorable. L’unité du résultat est celle des charges saisies.',
    steps: cases.map(([name, x]) => step(name, `= ${fmt(x, 2)}`)),
    results: [`${service} = ${fmt(G + Q, 2)}`],
    checks: [],
    warnings: ['Charges gravitaires seulement : neige, vent, séisme et coefficients ψ non traités.'],
  }
}

/** Paramètres du bloc rectangulaire de compression. */
function block(n: Norm, v: Record<string, number>) {
  const { fc, fy } = v
  if (n === 'ec') {
    if (fc > 50) throw new Error('Eurocode 2 : ce calcul couvre fck ≤ 50 MPa.')
    return { stress: (v.acc * fc) / v.gc, lambda: 0.8, fyd: fy / v.gs, ecu: 0.0035, phi: 1, text: `fcd = αcc·fck/γc = ${fmt((v.acc * fc) / v.gc, 2)} MPa ; fyd = fyk/γs = ${fmt(fy / v.gs)} MPa ; bloc de hauteur 0,8x` }
  }
  if (n === 'bael') {
    if (fc > 40) throw new Error('BAEL : ce calcul couvre fc28 ≤ 40 MPa.')
    const fbu = (0.85 * fc) / (v.theta * v.gb)
    return { stress: fbu, lambda: 0.8, fyd: fy / v.gs, ecu: 0.0035, phi: 1, text: `fbu = 0,85·fc28/(θ·γb) = ${fmt(fbu, 2)} MPa ; fsu = fe/γs = ${fmt(fy / v.gs)} MPa ; bloc de hauteur 0,8x` }
  }
  if (n === 'csa') {
    const a1 = Math.max(0.67, 0.85 - 0.0015 * fc), b1 = Math.max(0.67, 0.97 - 0.0025 * fc)
    return { stress: a1 * v.pc * fc, lambda: b1, fyd: v.ps * fy, ecu: 0.0035, phi: 1, text: `α1 = ${fmt(a1, 3)} ; β1 = ${fmt(b1, 3)} ; contrainte α1·φc·f′c = ${fmt(a1 * v.pc * fc, 2)} MPa ; φs·fy = ${fmt(v.ps * fy)} MPa` }
  }
  const b1 = fc <= 28 ? 0.85 : Math.max(0.65, 0.85 - (0.05 * (fc - 28)) / 7)
  return { stress: 0.85 * fc, lambda: b1, fyd: fy, ecu: 0.003, phi: v.pf, text: `contrainte 0,85·f′c = ${fmt(0.85 * fc, 2)} MPa ; β1 = ${fmt(b1, 3)} ; φ = ${v.pf}` }
}

/** Profondeur relative limite de l'axe neutre : l'acier tendu doit être plastifié. */
function limit(n: Norm, v: Record<string, number>) {
  if (n === 'csa') return 700 / (700 + v.fy)
  if (n === 'aci') return 0.003 / (0.006 + v.fy / 200000)
  return 0.0035 / (0.0035 + v.fy / v.gs / 200000)
}

function minimumSteel(n: Norm, v: Record<string, number>): [number, string] {
  const { b, h, d, fc, fy } = v
  if (n === 'ec') {
    const fctm = 0.3 * fc ** (2 / 3)
    return [Math.max((0.26 * fctm) / fy, 0.0013) * b * d, 'max(0,26·fctm/fyk ; 0,0013)·b·d']
  }
  if (n === 'csa') return [((0.2 * Math.sqrt(fc)) / fy) * b * h, '0,2·√f′c/fy · b·h']
  if (n === 'aci') return [(Math.max(0.25 * Math.sqrt(fc), 1.4) / fy) * b * d, 'max(0,25√f′c ; 1,4)/fy · b·d']
  return [(0.23 * b * d * (0.6 + 0.06 * fc)) / fy, '0,23·b·d·ft28/fe']
}

function checkBeam(v: Record<string, number>) {
  if (v.d >= v.h) throw new Error('La hauteur utile d doit être inférieure à la hauteur h.')
}

function design(n: Norm, v: Record<string, number>): Out {
  checkBeam(v)
  const { b, d } = v
  const k = block(n, v)
  const M = (v.M * 1e6) / k.phi
  const inside = d * d - (2 * M) / (k.stress * b)
  const lim = limit(n, v)
  const a = inside >= 0 ? d - Math.sqrt(inside) : NaN
  const x = a / k.lambda
  const steps = [step('Matériaux', k.text)]
  if (!(x / d <= lim)) {
    return {
      summary: 'Section insuffisante en armatures simples', formula: 'Le moment dépasse ce que la section peut reprendre avec des aciers tendus seuls.',
      steps: [...steps, step('Vérification', Number.isNaN(a) ? 'Le béton comprimé ne suffit pas.' : `x/d = ${fmt(x / d, 3)} > limite ${fmt(lim, 3)}`)],
      results: ['Augmentez b, d ou la résistance du béton, ou prévoyez des aciers comprimés (non traités ici).'], checks: [],
    }
  }
  const z = d - a / 2
  const As = M / (k.fyd * z)
  const [As0, rule] = minimumSteel(n, v)
  const needed = Math.max(As, As0)
  steps.push(
    step('Hauteur du bloc comprimé', `a = d − √(d² − 2M/(σ·b))${k.phi !== 1 ? ' avec M = Mu/φ' : ''} = ${fmt(a)} mm`, `x = a/${fmt(k.lambda, 3)} = ${fmt(x)} mm ; x/d = ${fmt(x / d, 3)} ≤ ${fmt(lim, 3)} ✓`),
    step('Bras de levier et acier', `z = d − a/2 = ${fmt(z)} mm`, `As = M/(σs·z) = ${fmt(As, 0)} mm²`),
    step('Acier minimal', `${rule} = ${fmt(As0, 0)} mm²`),
  )
  const moment = (k.stress * b * a * z * k.phi) / 1e6
  return {
    summary: `As à prévoir = ${fmt(needed, 0)} mm²`, formula: 'Équilibre d’une section rectangulaire avec bloc de compression rectangulaire, aciers tendus seuls.',
    steps,
    results: [`As calculé = ${fmt(As, 0)} mm²`, `As minimal = ${fmt(As0, 0)} mm²${As0 > As ? ' (gouverne)' : ''}`],
    checks: [`Moment repris par le béton comprimé = ${fmt(moment, 2)} kN·m ${Math.abs(moment - v.M) < 1e-6 * v.M ? '✓' : '✗'}`],
  }
}

function capacity(n: Norm, v: Record<string, number>): Out {
  checkBeam(v)
  const { b, d, As } = v
  const k = block(n, v)
  const a = (As * k.fyd) / (k.stress * b)
  const x = a / k.lambda
  const lim = limit(n, v)
  const M = (k.phi * As * k.fyd * (d - a / 2)) / 1e6
  const name = n === 'ec' ? 'MRd' : n === 'csa' ? 'Mr' : n === 'aci' ? 'φMn' : 'Mu résistant'
  const steps = [step('Matériaux', k.text), step('Équilibre des forces', `a = As·σs/(σ·b) = ${fmt(a)} mm ; x = ${fmt(x)} mm ; x/d = ${fmt(x / d, 3)} (limite ${fmt(lim, 3)})`)]
  if (x / d > lim) {
    return { summary: 'Section surarmée : moment non calculé', formula: 'L’acier ne serait pas plastifié ; ce cas n’est pas traité.', steps, results: ['Réduisez As ou agrandissez la section.'], checks: [] }
  }
  steps.push(step('Moment résistant', `${name} = ${n === 'aci' ? 'φ·' : ''}As·σs·(d − a/2) = ${fmt(M)} kN·m`))
  const [As0, rule] = minimumSteel(n, v)
  return {
    summary: `${name} = ${fmt(M)} kN·m`, formula: 'Aciers tendus seuls, plastifiés.', steps, results: [],
    checks: [`Acier minimal ${rule} = ${fmt(As0, 0)} mm² : ${As >= As0 ? 'respecté ✓' : 'NON respecté ✗'}`],
  }
}

function shear(n: Norm, v: Record<string, number>): Out {
  checkBeam(v)
  const { b, h, d, fc, fyw, As, Av } = v
  const V = v.V * 1000
  const root = Math.sqrt(fc)
  const kN = (x: number) => `${fmt(x / 1000)} kN`
  const mm = (x: number) => `${fmt(Math.floor(x), 0)} mm`
  const tooMuch = (limitText: string, steps: Step[], formula: string): Out => ({ summary: 'Section insuffisante à l’effort tranchant', steps, formula, results: [limitText, 'Augmentez la section ou la résistance du béton.'], checks: [] })
  const spaced = (s: number, smax: number, extra: string[], steps: Step[], formula: string, why: string): Out => ({
    summary: `Étriers : espacement s ≤ ${mm(Math.min(s, smax))}`, steps, formula,
    results: [why, `Espacement exigé par le calcul et l’aire minimale : ${mm(s)}`, `Espacement maximal : ${mm(smax)}`, ...extra], checks: [],
  })

  if (n === 'ec') {
    if (fc > 50) throw new Error('Eurocode 2 : ce calcul couvre fck ≤ 50 MPa.')
    if (v.cot < 1 || v.cot > 2.5) throw new Error('cot θ doit être compris entre 1 et 2,5.')
    const k = Math.min(2, 1 + Math.sqrt(200 / d)), rho = Math.min(0.02, As / (b * d))
    const main = (0.18 / v.gc) * k * Math.cbrt(100 * rho * fc), floor = 0.035 * k ** 1.5 * root
    const VRdc = Math.max(main, floor) * b * d
    const z = 0.9 * d, fywd = fyw / v.gs, fcd = (v.acc * fc) / v.gc
    const VRdmax = (b * z * 0.6 * (1 - fc / 250) * fcd) / (v.cot + 1 / v.cot)
    const formula = 'VRd,c sans étriers ; au-delà, treillis à bielles inclinées (θ) avec étriers verticaux.'
    const steps = [step('Sans armatures d’effort tranchant', `k = ${fmt(k, 3)} ; ρl = ${fmt(rho, 4)}`, `VRd,c = max(CRd,c·k·(100ρl·fck)^⅓ ; vmin)·b·d = ${kN(VRdc)}`), step('Écrasement des bielles', `VRd,max = b·z·ν1·fcd/(cot θ + tan θ) = ${kN(VRdmax)}`)]
    if (V > VRdmax) return tooMuch(`VEd = ${kN(V)} > VRd,max = ${kN(VRdmax)} (essayez un cot θ plus petit)`, steps, formula)
    const minimum = Av / (((0.08 * root) / fyw) * b)
    const needed = V > VRdc ? (Av * z * fywd * v.cot) / V : Infinity
    steps.push(step('Étriers', V > VRdc ? `s = Asw·z·fywd·cot θ / VEd = ${mm(needed)}` : 'VEd ≤ VRd,c : étriers minimaux (poutre)', `s pour ρw,min = 0,08√fck/fyk : ${mm(minimum)}`))
    return spaced(Math.min(needed, minimum), 0.75 * d, [], steps, formula, V > VRdc ? 'Des étriers calculés sont nécessaires.' : 'Le béton suffit ; étriers minimaux pour une poutre.')
  }
  if (n === 'csa') {
    const dv = Math.max(0.9 * d, 0.72 * h), sq = Math.min(root, 8)
    const Vc = v.pc * 0.18 * sq * b * dv
    const bare = v.pc * (h <= 250 ? 0.21 : 230 / (1000 + dv)) * sq * b * dv
    const Vmax = 0.25 * v.pc * fc * b * dv
    const cot = 1 / Math.tan((35 * Math.PI) / 180)
    const formula = 'Vr = Vc + Vs, méthode simplifiée : θ = 35°, β = 0,18 avec étriers minimaux.'
    const steps = [step('Données', `dv = max(0,9d ; 0,72h) = ${fmt(dv)} mm`), step('Béton', `Vc (avec étriers minimaux) = φc·β·√f′c·b·dv = ${kN(Vc)}`, `Vc (sans étriers) = ${kN(bare)}`), step('Limite', `Vr,max = 0,25·φc·f′c·b·dv = ${kN(Vmax)}`)]
    if (V > Vmax) return tooMuch(`Vf = ${kN(V)} > Vr,max = ${kN(Vmax)}`, steps, formula)
    const minimum = (Av * fyw) / (0.06 * root * b)
    const needed = V > Vc ? (v.ps * Av * fyw * dv * cot) / (V - Vc) : Infinity
    const smax = V > 0.125 * v.pc * fc * b * dv ? Math.min(300, 0.35 * dv) : Math.min(600, 0.7 * dv)
    steps.push(step('Étriers', V > Vc ? `s = φs·Av·fy·dv·cot 35° / (Vf − Vc) = ${mm(needed)}` : 'Vf ≤ Vc', `s pour Av,min = 0,06√f′c·b·s/fy : ${mm(minimum)}`))
    return spaced(Math.min(needed, minimum), smax, V <= bare ? ['Vf ≤ Vc sans étriers : ils peuvent ne pas être exigés (vérifier les conditions de la norme).'] : [], steps, formula, V > Vc ? 'Des étriers calculés sont nécessaires.' : 'Le béton et les étriers minimaux suffisent.')
  }
  if (n === 'aci') {
    const sq = Math.min(root, 8.3), rho = As / (b * d), fyt = Math.min(fyw, 420)
    const Vc = Math.max(0.17 * sq, 0.66 * Math.cbrt(rho) * sq) * b * d
    const size = Math.min(1, Math.sqrt(2 / (1 + 0.004 * d)))
    const bare = Math.min(0.66 * size * Math.cbrt(rho) * sq, 0.42 * sq) * b * d
    const threshold = v.pv * 0.083 * sq * b * d
    const Vmax = v.pv * (Vc + 0.66 * sq * b * d)
    const formula = 'φVn = φ(Vc + Vs). Vc avec étriers minimaux : plus grande des équations (a) et (b) du tableau 22.5.5.1.'
    const steps = [step('Béton', `Vc (avec Av,min) = ${kN(Vc)}`, `Vc (sans étriers, avec effet d’échelle λs = ${fmt(size, 3)}) = ${kN(bare)}`), step('Limite', `φ(Vc + 0,66√f′c·b·d) = ${kN(Vmax)}`)]
    if (V > Vmax) return tooMuch(`Vu = ${kN(V)} > ${kN(Vmax)}`, steps, formula)
    const minimum = (Av * fyt) / (Math.max(0.062 * sq, 0.35) * b)
    const Vs = Math.max(0, V / v.pv - Vc)
    const needed = Vs > 0 ? (Av * fyt * d) / Vs : Infinity
    const smax = Vs > 0.33 * sq * b * d ? Math.min(d / 4, 300) : Math.min(d / 2, 600)
    steps.push(step('Étriers', Vs > 0 ? `Vs = Vu/φ − Vc = ${kN(Vs)} ; s = Av·fyt·d/Vs = ${mm(needed)}` : 'Vu ≤ φVc', `s pour Av,min : ${mm(minimum)}`, fyt < fyw ? 'fyt plafonné à 420 MPa.' : `fyt = ${fyt} MPa`))
    return spaced(Math.min(needed, minimum), smax, V <= Math.min(threshold, v.pv * bare) ? [`Vu ≤ φ·0,083√f′c·b·d = ${kN(threshold)} : des étriers ne sont pas exigés.`] : [], steps, formula, Vs > 0 ? 'Des étriers calculés sont nécessaires.' : 'Le béton et les étriers minimaux suffisent.')
  }
  const tau = V / (b * d), harmful = v.harmful === 1
  const maximum = harmful ? Math.min((0.15 * fc) / v.gb, 4) : Math.min((0.2 * fc) / v.gb, 5)
  const ft = Math.min(0.6 + 0.06 * fc, 3.3)
  const formula = 'Flexion simple, armatures d’âme droites, sans reprise de bétonnage (k = 1).'
  const steps = [step('Contrainte tangente', `τu = Vu/(b·d) = ${fmt(tau, 3)} MPa`), step('Limite', `τ limite = ${fmt(maximum, 2)} MPa (${harmful ? 'fissuration préjudiciable' : 'fissuration peu préjudiciable'})`)]
  if (tau > maximum) return tooMuch(`τu = ${fmt(tau, 3)} MPa > ${fmt(maximum, 2)} MPa`, steps, formula)
  const needed = tau > 0.3 * ft ? (Av * 0.9 * fyw) / (b * v.gs * (tau - 0.3 * ft)) : Infinity
  const minimum = (Av * fyw) / (0.4 * b)
  steps.push(step('Armatures d’âme', needed === Infinity ? 'τu ≤ 0,3·ft28 : le minimum gouverne' : `At/(b·st) ≥ γs(τu − 0,3·ft28)/(0,9·fe) → st = ${mm(needed)}`, `Minimum At·fe/(b·st) ≥ 0,4 MPa → st = ${mm(minimum)}`))
  return spaced(Math.min(needed, minimum), Math.min(0.9 * d, 400), [], steps, formula, needed < minimum ? 'Le calcul gouverne.' : 'Le minimum réglementaire gouverne.')
}

function column(n: Norm, v: Record<string, number>): Out {
  const { b, h, fc, fy, As, N } = v
  const Ag = b * h, small = Math.min(b, h), ratio = As / Ag
  let R: number, name: string, formula: string, range: [number, number, string]
  const steps: Step[] = []
  if (n === 'ec') {
    if (fc > 50) throw new Error('Eurocode 2 : ce calcul couvre fck ≤ 50 MPa.')
    const fcd = (v.acc * fc) / v.gc, sigma = Math.min(fy / v.gs, 400)
    R = (Ag - As) * fcd + As * sigma
    name = 'NRd (section)'; formula = 'Résistance de la section seule en compression pure (déformation limitée à 2 ‰, donc σs ≤ 400 MPa).'
    steps.push(step('Résistance', `NRd = (Ac − As)·fcd + As·σs = ${fmt(R / 1000, 0)} kN avec fcd = ${fmt(fcd, 2)} et σs = ${fmt(sigma)} MPa`))
    range = [Math.max(0.002, N ? (0.1 * N * 1000) / (fy / v.gs) / Ag : 0), 0.04, 'max(0,10·NEd/fyd ; 0,002·Ac) à 0,04·Ac']
  } else if (n === 'csa') {
    const a1 = Math.max(0.67, 0.85 - 0.0015 * fc)
    const Pro = a1 * v.pc * fc * (Ag - As) + v.ps * fy * As
    const k = Math.min(0.8, 0.2 + 0.002 * small)
    R = k * Pro
    name = 'Pr,max'; formula = 'Poteau court à ligatures : Pr,max = (0,2 + 0,002h)·Pro ≤ 0,80·Pro.'
    steps.push(step('Résistance', `Pro = α1·φc·f′c(Ag − Ast) + φs·fy·Ast = ${fmt(Pro / 1000, 0)} kN`, `Pr,max = ${fmt(k, 3)}·Pro = ${fmt(R / 1000, 0)} kN`))
    range = [0.01, 0.08, '1 % à 8 % de Ag']
  } else if (n === 'aci') {
    const Po = 0.85 * fc * (Ag - As) + Math.min(fy, 550) * As
    R = v.pn * 0.8 * Po
    name = 'φPn,max'; formula = 'Poteau court à étriers : φPn,max = φ·0,80·Po.'
    steps.push(step('Résistance', `Po = 0,85·f′c(Ag − Ast) + fy·Ast = ${fmt(Po / 1000, 0)} kN`, `φPn,max = ${v.pn}·0,80·Po = ${fmt(R / 1000, 0)} kN`))
    range = [0.01, 0.08, '1 % à 8 % de Ag']
  } else {
    const lambda = (v.lf * Math.sqrt(12)) / small
    if (lambda > 70) throw new Error(`BAEL : élancement λ = ${fmt(lambda)} > 70, hors du domaine de la méthode forfaitaire.`)
    const alpha = lambda <= 50 ? 0.85 / (1 + 0.2 * (lambda / 35) ** 2) : 0.6 * (50 / lambda) ** 2
    const Br = (b - 20) * (h - 20)
    R = alpha * ((Br * fc) / (0.9 * v.gb) + (As * fy) / v.gs)
    name = 'Nu résistant'; formula = 'Compression « centrée » : Nu ≤ α[Br·fc28/(0,9γb) + A·fe/γs].'
    steps.push(step('Élancement', `λ = lf·√12/a = ${fmt(lambda)} ; α = ${fmt(alpha, 3)}`), step('Résistance', `Br = (b − 2 cm)(h − 2 cm) = ${fmt(Br, 0)} mm² ; Nu = ${fmt(R / 1000, 0)} kN`))
    range = [Math.max(0.002, (400 * 2 * (b + h)) / 1000 / Ag), 0.05, 'max(4 cm²/m de périmètre ; 0,2 %) à 5 %']
  }
  const checks = [`Taux d’acier ${fmt(ratio * 100, 2)} % (${range[2]}) : ${ratio >= range[0] - 1e-12 && ratio <= range[1] ? 'respecté ✓' : 'NON respecté ✗'}`]
  if (N) checks.unshift(`Effort à reprendre ${fmt(N, 0)} kN ${N * 1000 <= R ? '≤' : '>'} ${fmt(R / 1000, 0)} kN : ${N * 1000 <= R ? 'vérifié ✓' : 'NON vérifié ✗'}`)
  return {
    summary: `${name} = ${fmt(R / 1000, 0)} kN`, formula, steps, results: N ? [checks[0]] : [], checks,
    warnings: [n === 'bael' ? 'Valable pour des charges appliquées après 90 jours ; flexion composée non traitée.' : 'Élancement, excentricité et moments NON vérifiés : ils réduisent la résistance réelle.'],
  }
}

export function solveConcrete(n: Norm, op: Op, values: Record<string, string>, factors: Record<string, string> = {}): AnalysisResult {
  const v = { ...read(factorsFor(n), factors, true), ...read(fieldsFor(op, n), values) }
  const out = { loads, design, capacity, shear, column }[op](n, v)
  return {
    summary: out.summary, method: `${NORMS[n].label} : ${OPS[op]}`, formula: out.formula, steps: out.steps, results: out.results, checks: out.checks,
    note: [...(out.warnings ?? []), `Référence : ${NORMS[n].edition}. Outil d’étude : à vérifier avec ton cours ou le texte de la norme avant tout usage réel.`].join(' '),
    detailed: true,
  }
}
