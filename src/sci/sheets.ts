/** Fiches de calcul du génie civil et des probabilités. Chaque fiche affiche ses hypothèses et ses unités. */
import type { AnalysisResult } from './analysis'
import type { Step } from './linear'
import { solveFrame, type FrameData } from './frame'

export type SheetGroup = 'materials' | 'frames' | 'hydraulics' | 'soils' | 'proba'
/** pos : strictement positif ; min0 : positif ou nul ; any : tout nombre ; int : entier ≥ 0 */
export interface Field { key: string; label: string; example: string; kind?: 'pos' | 'min0' | 'any' | 'int' | 'table' | 'choice'; options?: [string, string][]; optional?: boolean }
export interface SheetResult extends AnalysisResult { frame?: FrameData }
interface Out { summary: string; formula: string; steps: Step[]; results?: string[]; checks?: string[]; warnings?: string[]; frame?: FrameData }
export interface Sheet { group: SheetGroup; label: string; fields: Field[]; run(v: Record<string, number>, t: Record<string, string>): Out }

const n = (key: string, label: string, example: number, kind: Field['kind'] = 'pos', optional?: boolean): Field => ({ key, label, example: String(example), kind, optional })
const table = (key: string, label: string, example: string, optional?: boolean): Field => ({ key, label, example, kind: 'table', optional })
const choice = (key: string, label: string, options: [string, string][]): Field => ({ key, label, example: options[0][0], kind: 'choice', options })
export const fmt = (x: number, digits = 4) => (Math.abs(x) < 1e-10 ? 0 : Number(x.toPrecision(digits))).toLocaleString('fr-CA', { maximumSignificantDigits: digits }).replace(/\u202f|\u00a0/g, ' ')
const step = (title: string, ...lines: string[]): Step => ({ title, lines })
const G = 9.81
const rad = (d: number) => (d * Math.PI) / 180

/** Lignes « a ; b ; c » (la virgule est le séparateur décimal). */
export function rows(text: string, label: string, min: number, max = min) {
  return text.split('\n').map((l) => l.trim()).filter(Boolean).map((line, i) => {
    const cells = line.split(/[;\t]|\s+/).map((c) => c.trim()).filter(Boolean)
    if (cells.length < min || cells.length > max) throw new Error(`${label}, ligne ${i + 1} : ${min === max ? min : `${min} à ${max}`} valeurs attendues, séparées par « ; ».`)
    return cells.map((c) => {
      const x = Number(c.replace(',', '.').replace('−', '-'))
      return /^[A-Za-z]$/.test(c) ? c.toUpperCase() : Number.isFinite(x) ? x : (() => { throw new Error(`${label}, ligne ${i + 1} : « ${c} » n’est pas un nombre.`) })()
    })
  })
}

// ---------- Résistance des matériaux et géométrie ----------
const axial: Sheet = {
  group: 'materials', label: 'Traction et compression : contrainte et allongement',
  fields: [n('N', 'Effort normal N (kN, + traction)', 120, 'any'), n('A', 'Aire A (mm²)', 1500), n('L', 'Longueur L (m)', 3), n('E', 'Module E (GPa)', 200)],
  run: ({ N, A, L, E }) => {
    const s = (N * 1000) / A, e = s / (E * 1000), d = e * L * 1000
    return { summary: `σ = ${fmt(s)} MPa ; ΔL = ${fmt(d)} mm`, formula: 'σ = N/A ; ε = σ/E ; ΔL = ε·L (élasticité linéaire, effort centré).', steps: [step('Contrainte', `σ = ${fmt(N)}·10³/${fmt(A)} = ${fmt(s)} MPa`), step('Déformation', `ε = σ/E = ${fmt(e)}`), step('Allongement', `ΔL = ε·L = ${fmt(d)} mm`)] }
  },
}
const bending: Sheet = {
  group: 'materials', label: 'Flexion : contrainte normale',
  fields: [n('M', 'Moment M (kN·m)', 50, 'any'), n('I', 'Moment quadratique I (cm⁴)', 8356), n('y', 'Distance à la fibre neutre y (mm)', 150), n('fy', 'Limite d’élasticité (MPa)', 235, 'pos', true)],
  run: ({ M, I, y, fy }) => {
    const s = (Math.abs(M) * 1e6 * y) / (I * 1e4)
    return { summary: `σmax = ${fmt(s)} MPa`, formula: 'σ = M·y/I (flexion simple, matériau élastique, section plane).', steps: [step('Contrainte à la fibre', `σ = ${fmt(Math.abs(M))}·10⁶·${fmt(y)} / (${fmt(I)}·10⁴) = ${fmt(s)} MPa`), step('Module de flexion', `W = I/y = ${fmt((I * 10) / y)} cm³`)], checks: fy ? [`σ/fy = ${fmt(s / fy, 3)} : ${s <= fy ? 'reste élastique ✓' : 'dépasse la limite ✗'}`] : [] }
  },
}
const torsion: Sheet = {
  group: 'materials', label: 'Torsion d’un arbre circulaire',
  fields: [n('T', 'Couple T (kN·m)', 2), n('D', 'Diamètre extérieur D (mm)', 60), n('d', 'Diamètre intérieur (mm, 0 si plein)', 0, 'min0'), n('L', 'Longueur L (m)', 1.5), n('Gm', 'Module G (GPa)', 80)],
  run: ({ T, D, d, L, Gm }) => {
    if (d >= D) throw new Error('Le diamètre intérieur doit être plus petit que le diamètre extérieur.')
    const J = (Math.PI * (D ** 4 - d ** 4)) / 32, tau = (T * 1e6 * D) / 2 / J, th = (T * 1e6 * L * 1000) / (Gm * 1000 * J)
    return { summary: `τmax = ${fmt(tau)} MPa ; θ = ${fmt((th * 180) / Math.PI)}°`, formula: 'τ = T·r/J ; θ = T·L/(G·J) (section circulaire uniquement).', steps: [step('Moment quadratique polaire', `J = π(D⁴ − d⁴)/32 = ${fmt(J)} mm⁴`), step('Cisaillement maximal', `τ = T·(D/2)/J = ${fmt(tau)} MPa`), step('Angle de torsion', `θ = ${fmt(th)} rad`)] }
  },
}
const shearStress: Sheet = {
  group: 'materials', label: 'Cisaillement dû à l’effort tranchant',
  fields: [choice('shape', 'Section', [['rect', 'rectangulaire'], ['circle', 'circulaire pleine']]), n('V', 'Effort tranchant V (kN)', 80), n('b', 'Largeur b ou diamètre D (mm)', 200), n('h', 'Hauteur h (mm, rectangle)', 400, 'pos', true)],
  run: ({ V, b, h }, t) => {
    const circle = t.shape === 'circle'
    if (!circle && !h) throw new Error('Hauteur h : case vide.')
    const A = circle ? (Math.PI * b * b) / 4 : b * h, k = circle ? 4 / 3 : 1.5, mean = (V * 1000) / A
    return { summary: `τmax = ${fmt(k * mean)} MPa`, formula: 'τ = V·Q/(I·b) ; maximum à la fibre neutre : 1,5·V/A (rectangle), 4/3·V/A (cercle).', steps: [step('Contrainte moyenne', `V/A = ${fmt(mean)} MPa`), step('Maximum', `τmax = ${circle ? '4/3' : '1,5'}·V/A = ${fmt(k * mean)} MPa`)] }
  },
}
const buckling: Sheet = {
  group: 'materials', label: 'Flambement d’Euler',
  fields: [n('E', 'Module E (GPa)', 200), n('I', 'Moment quadratique minimal I (cm⁴)', 604), n('A', 'Aire A (cm²)', 53.8), n('L', 'Longueur L (m)', 4), choice('K', 'Liaisons aux extrémités', [['1', 'articulée – articulée (K = 1)'], ['0.5', 'encastrée – encastrée (K = 0,5)'], ['0.7', 'encastrée – articulée (K = 0,7)'], ['2', 'encastrée – libre (K = 2)']]), n('fy', 'Limite d’élasticité (MPa)', 235)],
  run: ({ E, I, A, L, fy }, t) => {
    const K = Number(t.K), lf = K * L * 1000, P = (Math.PI ** 2 * E * 1000 * I * 1e4) / lf ** 2 / 1000, i = Math.sqrt((I * 1e4) / (A * 100)), lam = lf / i, s = (P * 1000) / (A * 100)
    const valid = s <= fy
    return {
      summary: valid ? `Charge critique Pcr = ${fmt(P)} kN` : `Euler non valable : la section plastifie avant (A·fy = ${fmt((A * 100 * fy) / 1000)} kN)`,
      formula: 'Pcr = π²·E·I/(K·L)², poutre droite idéale sans défaut.', steps: [step('Longueur de flambement', `lf = K·L = ${fmt(lf)} mm`), step('Élancement', `i = √(I/A) = ${fmt(i)} mm ; λ = lf/i = ${fmt(lam)}`), step('Charge critique', `Pcr = ${fmt(P)} kN ; σcr = ${fmt(s)} MPa`)],
      warnings: ['Charge théorique : un dimensionnement réel applique les courbes de flambement de la norme (non traitées ici).'],
    }
  },
}
const mohr: Sheet = {
  group: 'materials', label: 'Contraintes principales (cercle de Mohr)',
  fields: [n('x', 'σx (MPa)', 80, 'any'), n('y', 'σy (MPa)', 20, 'any'), n('t', 'τxy (MPa)', 40, 'any')],
  run: ({ x, y, t }) => {
    const c = (x + y) / 2, r = Math.hypot((x - y) / 2, t), s1 = c + r, s2 = c - r, th = (Math.atan2(2 * t, x - y) * 90) / Math.PI
    return { summary: `σ1 = ${fmt(s1)} MPa ; σ2 = ${fmt(s2)} MPa`, formula: 'Centre (σx+σy)/2, rayon √(((σx−σy)/2)² + τ²). État plan de contraintes.', steps: [step('Cercle de Mohr', `centre = ${fmt(c)} ; rayon = ${fmt(r)}`), step('Direction principale', `θp = ${fmt(th)}° (angle de x vers σ1)`)], results: [`τmax (dans le plan) = ${fmt(r)} MPa`, `θp = ${fmt(th)}°`, `Von Mises = ${fmt(Math.sqrt(s1 * s1 - s1 * s2 + s2 * s2))} MPa`] }
  },
}
const inertia: Sheet = {
  group: 'materials', label: 'Section composée : centre de gravité, produit d’inertie, axes principaux',
  fields: [table('r', 'Rectangles : b ; h ; x ; y du coin bas gauche ; −1 si c’est un trou (mm)', '20;200;0;0\n120;20;20;0')],
  run: (_, t) => {
    const list = rows(t.r, 'Rectangles', 4, 5).map((r) => r.map(Number)).map(([b, h, x, y, s]) => { if (!(b > 0 && h > 0)) throw new Error('b et h doivent être positifs.'); const k = s === -1 ? -1 : 1; return { A: k * b * h, x: x + b / 2, y: y + h / 2, ix: (k * b * h ** 3) / 12, iy: (k * h * b ** 3) / 12 } })
    if (!list.length) throw new Error('Ajoutez au moins un rectangle.')
    const A = list.reduce((a, r) => a + r.A, 0)
    if (!(A > 0)) throw new Error('L’aire totale doit être positive.')
    const Sx = list.reduce((a, r) => a + r.A * r.y, 0), Sy = list.reduce((a, r) => a + r.A * r.x, 0), xg = Sy / A, yg = Sx / A
    const Ix = list.reduce((a, r) => a + r.ix + r.A * (r.y - yg) ** 2, 0), Iy = list.reduce((a, r) => a + r.iy + r.A * (r.x - xg) ** 2, 0), Ixy = list.reduce((a, r) => a + r.A * (r.x - xg) * (r.y - yg), 0)
    const c = (Ix + Iy) / 2, R = Math.hypot((Ix - Iy) / 2, Ixy), th = (Math.atan2(-2 * Ixy, Ix - Iy) * 90) / Math.PI
    return { summary: `G (${fmt(xg)} ; ${fmt(yg)}) mm ; A = ${fmt(A)} mm²`, formula: 'Théorème de Huygens appliqué à chaque rectangle.', steps: [step('Moments statiques', `Sx = Σ A·y = ${fmt(Sx)} mm³ ; Sy = Σ A·x = ${fmt(Sy)} mm³`), step('Centre de gravité', `xG = Sy/A = ${fmt(xg)} ; yG = Sx/A = ${fmt(yg)}`), step('Axes par G', `Ix = ${fmt(Ix)} ; Iy = ${fmt(Iy)} ; Ixy = ${fmt(Ixy)} mm⁴`)], results: [`Ix = ${fmt(Ix)} mm⁴`, `Iy = ${fmt(Iy)} mm⁴`, `Ixy = ${fmt(Ixy)} mm⁴`, `I1 = ${fmt(c + R)} ; I2 = ${fmt(c - R)} mm⁴ ; θ = ${fmt(th)}°`] }
  },
}
const solids: Sheet = {
  group: 'materials', label: 'Aires et volumes',
  fields: [choice('shape', 'Forme', [['disk', 'disque (a = rayon)'], ['trapezoid', 'trapèze (a, b = bases ; h = hauteur)'], ['prism', 'pavé (a × b × h)'], ['cylinder', 'cylindre (a = rayon ; h)'], ['cone', 'cône (a = rayon ; h)'], ['frustum', 'tronc de cône (a, b = rayons ; h)'], ['sphere', 'sphère (a = rayon)']]), n('a', 'a', 2), n('b', 'b', 1, 'pos', true), n('h', 'h', 3, 'pos', true)],
  run: ({ a, b, h }, t) => {
    const need = (x: number, k: string) => { if (!x) throw new Error(`${k} : case vide.`); return x }
    const P = Math.PI
    const [label, value, rule] = ({
      disk: () => ['Aire', P * a * a, 'π·r²'], trapezoid: () => ['Aire', ((a + need(b, 'b')) * need(h, 'h')) / 2, '(a + b)·h/2'], prism: () => ['Volume', a * need(b, 'b') * need(h, 'h'), 'a·b·h'],
      cylinder: () => ['Volume', P * a * a * need(h, 'h'), 'π·r²·h'], cone: () => ['Volume', (P * a * a * need(h, 'h')) / 3, 'π·r²·h/3'],
      frustum: () => ['Volume', (P * need(h, 'h') * (a * a + a * need(b, 'b') + b * b)) / 3, 'π·h(a² + ab + b²)/3'], sphere: () => ['Volume', (4 / 3) * P * a ** 3, '4π·r³/3'],
    } as Record<string, () => [string, number, string]>)[t.shape]()
    return { summary: `${label} = ${fmt(value, 6)}`, formula: `${label} = ${rule}. L’unité suit celle des dimensions saisies.`, steps: [step('Calcul', `${rule} = ${fmt(value, 6)}`)] }
  },
}

// ---------- Portiques ----------
const frame: Sheet = {
  group: 'frames', label: 'Portique plan : N, V, M et déplacements',
  fields: [
    table('nodes', 'Nœuds : x ; y (m), un par ligne', '0;0\n0;3\n5;3\n5;0'),
    table('bars', 'Barres : nœud début ; nœud fin', '1;2\n2;3\n3;4'),
    table('supports', 'Appuis : nœud ; E (encastré), A (articulé) ou R (appui simple vertical)', '1;E\n4;E'),
    table('loads', 'Forces aux nœuds : nœud ; Fx ; Fy ; M (kN, kN·m ; Fy négatif vers le bas)', '2;10;0;0', true),
    table('udl', 'Charges réparties : barre ; q (kN/m, vertical vers le bas)', '2;20', true),
    n('E', 'Module E (GPa)', 200), n('A', 'Aire A des barres (cm²)', 53.8), n('I', 'Inertie I des barres (cm⁴)', 8356),
  ],
  run: ({ E, A, I }, t) => {
    const data = solveFrame({
      nodes: rows(t.nodes, 'Nœuds', 2).map((r) => [Number(r[0]), Number(r[1])]),
      bars: rows(t.bars, 'Barres', 2).map((r) => [Number(r[0]) - 1, Number(r[1]) - 1]),
      supports: rows(t.supports, 'Appuis', 2).map((r) => ({ node: Number(r[0]) - 1, type: String(r[1]) })),
      loads: rows(t.loads ?? '', 'Forces', 4).map((r) => ({ node: Number(r[0]) - 1, fx: Number(r[1]), fy: Number(r[2]), m: Number(r[3]) })),
      udl: rows(t.udl ?? '', 'Charges réparties', 2).map((r) => ({ bar: Number(r[0]) - 1, q: Number(r[1]) })),
      EA: E * A * 100, EI: E * I * 0.01,
    })
    const peak = Math.max(...data.members.map((m) => Math.abs(m.Mmax)))
    return {
      summary: `M maximal = ${fmt(peak)} kN·m`, formula: 'Méthode des déplacements (rigidité directe), barres droites élastiques, efforts normaux et flexion, sans effets du second ordre ni déformation de cisaillement.',
      steps: [
        step('Rigidités', `EA = ${fmt(E * A * 100)} kN ; EI = ${fmt(E * I * 0.01)} kN·m²`),
        step('Déplacements des nœuds (mm, mm, mrad)', ...data.displacements.map((d, i) => `nœud ${i + 1} : ux = ${fmt(d[0] * 1000)} ; uy = ${fmt(d[1] * 1000)} ; θ = ${fmt(d[2] * 1000)}`)),
        step('Efforts aux extrémités (N + en traction ; M + fibre inférieure tendue)', ...data.members.map((m, i) => `barre ${i + 1} : N = ${fmt(m.N0)} → ${fmt(m.N1)} ; V = ${fmt(m.V0)} → ${fmt(m.V1)} ; M = ${fmt(m.M0)} → ${fmt(m.M1)}`)),
      ],
      results: [...data.reactions.map((r) => `Réaction au nœud ${r.node + 1} : Rx = ${fmt(r.rx)} kN ; Ry = ${fmt(r.ry)} kN ; M = ${fmt(r.m)} kN·m`), ...data.members.map((m, i) => `Barre ${i + 1} : M max = ${fmt(m.Mmax)} kN·m`)],
      checks: [`Équilibre global : ΣFx = ${fmt(data.residual[0])} ; ΣFy = ${fmt(data.residual[1])} ${Math.hypot(...data.residual) < 1e-6 ? '✓' : '✗'}`],
      warnings: ['Unités : m, kN.'], frame: data,
    }
  },
}

// ---------- Hydraulique ----------
const flow: Sheet = {
  group: 'hydraulics', label: 'Débit et vitesse dans une conduite',
  fields: [n('Q', 'Débit Q (L/s)', 20), n('D', 'Diamètre D (mm)', 150)],
  run: ({ Q, D }) => { const A = (Math.PI * (D / 1000) ** 2) / 4, V = Q / 1000 / A; return { summary: `V = ${fmt(V)} m/s`, formula: 'Q = V·A (conduite pleine).', steps: [step('Section', `A = π·D²/4 = ${fmt(A)} m²`), step('Vitesse', `V = Q/A = ${fmt(V)} m/s`)] } },
}
const wall: Sheet = {
  group: 'hydraulics', label: 'Pression et poussée de l’eau sur une paroi verticale',
  fields: [n('h', 'Profondeur d’eau h (m)', 3), n('b', 'Largeur de la paroi b (m)', 1), n('rho', 'Masse volumique (kg/m³)', 1000)],
  run: ({ h, b, rho }) => { const p = (rho * G * h) / 1000, F = (p * h * b) / 2; return { summary: `F = ${fmt(F)} kN à ${fmt(h / 3)} m du fond`, formula: 'p = ρ·g·z (pression relative) ; F = ρ·g·h²·b/2, appliquée à h/3 du fond.', steps: [step('Pression au fond', `p = ${fmt(p)} kPa`), step('Résultante', `F = p·h·b/2 = ${fmt(F)} kN`), step('Moment à la base', `M = F·h/3 = ${fmt((F * h) / 3)} kN·m`)] } },
}
const bernoulli: Sheet = {
  group: 'hydraulics', label: 'Bernoulli : pression au point 2',
  fields: [n('p1', 'Pression p1 (kPa)', 200, 'any'), n('v1', 'Vitesse V1 (m/s)', 2, 'min0'), n('z1', 'Cote z1 (m)', 0, 'any'), n('v2', 'Vitesse V2 (m/s)', 4, 'min0'), n('z2', 'Cote z2 (m)', 5, 'any'), n('hf', 'Pertes de charge entre 1 et 2 (m)', 0, 'min0')],
  run: ({ p1, v1, z1, v2, z2, hf }) => {
    const H = (p1 * 1000) / (1000 * G) + v1 ** 2 / (2 * G) + z1, p2 = (1000 * G * (H - hf - v2 ** 2 / (2 * G) - z2)) / 1000
    return { summary: `p2 = ${fmt(p2)} kPa`, formula: 'p1/ρg + V1²/2g + z1 = p2/ρg + V2²/2g + z2 + ΔH (eau, régime permanent, incompressible).', steps: [step('Charge au point 1', `H1 = ${fmt(H)} m`), step('Point 2', `p2 = ρg(H1 − ΔH − V2²/2g − z2) = ${fmt(p2)} kPa`)], warnings: p2 < -98 ? ['Pression inférieure au vide absolu ou à la pression de vapeur : la situation est physiquement impossible (cavitation).'] : [] }
  },
}
export function friction(Re: number, rel: number) {
  if (Re < 2000) return 64 / Re
  let x = -2 * Math.log10(rel / 3.7 + 5.74 / Re ** 0.9)
  for (let i = 0; i < 100; i++) x = -2 * Math.log10(rel / 3.7 + (2.51 * x) / Re)
  return 1 / (x * x)
}
const headloss: Sheet = {
  group: 'hydraulics', label: 'Pertes de charge (Darcy-Weisbach, Colebrook)',
  fields: [n('Q', 'Débit Q (L/s)', 20), n('D', 'Diamètre D (mm)', 150), n('L', 'Longueur L (m)', 200), n('k', 'Rugosité k (mm)', 0.1, 'min0'), n('nu', 'Viscosité cinématique (10⁻⁶ m²/s)', 1), n('K', 'Somme des coefficients singuliers ΣK', 2, 'min0')],
  run: ({ Q, D, L, k, nu, K }) => {
    const d = D / 1000, V = Q / 1000 / ((Math.PI * d * d) / 4), Re = (V * d) / (nu * 1e-6), f = friction(Re, k / D), lin = ((f * L) / d) * (V * V) / (2 * G), loc = (K * V * V) / (2 * G)
    return { summary: `Perte de charge totale = ${fmt(lin + loc)} m`, formula: 'ΔH = (f·L/D + ΣK)·V²/2g ; f = 64/Re en laminaire, équation de Colebrook en turbulent.', steps: [step('Vitesse et Reynolds', `V = ${fmt(V)} m/s ; Re = ${fmt(Re)} (${Re < 2000 ? 'laminaire' : Re < 4000 ? 'transition' : 'turbulent'})`), step('Coefficient de frottement', `f = ${fmt(f)}`), step('Pertes', `linéaires : ${fmt(lin)} m ; singulières : ${fmt(loc)} m`)], results: [`Soit ${fmt((lin + loc) * G)} kPa`], warnings: Re >= 2000 && Re < 4000 ? ['Régime de transition : la valeur de f est incertaine.'] : [] }
  },
}
const channel: Sheet = {
  group: 'hydraulics', label: 'Canal à surface libre (Manning)',
  fields: [n('b', 'Largeur au fond b (m)', 2), n('y', 'Hauteur d’eau y (m)', 1), n('m', 'Fruit des berges m (horizontal pour 1 vertical)', 0, 'min0'), n('n', 'Coefficient de Manning n', 0.013), n('S', 'Pente S (m/m)', 0.001)],
  run: (v) => {
    const { b, y, m, S } = v, A = (b + m * y) * y, P = b + 2 * y * Math.hypot(1, m), R = A / P, V = (1 / v.n) * R ** (2 / 3) * Math.sqrt(S), Fr = V / Math.sqrt((G * A) / (b + 2 * m * y))
    return { summary: `Q = ${fmt(V * A)} m³/s ; V = ${fmt(V)} m/s`, formula: 'V = (1/n)·R^(2/3)·S^(1/2), écoulement uniforme (unités SI).', steps: [step('Géométrie', `A = ${fmt(A)} m² ; P = ${fmt(P)} m ; R = ${fmt(R)} m`), step('Vitesse et débit', `V = ${fmt(V)} m/s ; Q = V·A = ${fmt(V * A)} m³/s`), step('Froude', `Fr = ${fmt(Fr, 3)} : régime ${Fr < 1 ? 'fluvial' : 'torrentiel'}`)], results: [`Fr = ${fmt(Fr, 3)} (${Fr < 1 ? 'fluvial' : 'torrentiel'})`] }
  },
}

// ---------- Géotechnique ----------
const stresses: Sheet = {
  group: 'soils', label: 'Contraintes verticales totale et effective',
  fields: [table('layers', 'Couches de haut en bas : épaisseur (m) ; γ humide ; γ saturé (kN/m³)', '2;18;19\n3;17;20'), n('zw', 'Profondeur de la nappe (m)', 1.5, 'min0'), n('z', 'Profondeur du point (m)', 4), n('q', 'Surcharge en surface q (kPa)', 0, 'min0')],
  run: ({ zw, z, q }, t) => {
    let top = 0, s = q
    const steps: Step[] = []
    for (const [h, g, gs] of rows(t.layers, 'Couches', 3).map((r) => r.map(Number))) {
      if (!(h > 0 && g > 0 && gs > 0)) throw new Error('Épaisseurs et poids volumiques doivent être positifs.')
      const bottom = Math.min(top + h, z)
      if (bottom <= top) break
      const dry = Math.max(0, Math.min(bottom, zw) - top), wet = bottom - top - dry
      s += g * dry + gs * wet
      steps.push(step(`De ${fmt(top)} à ${fmt(bottom)} m`, `Δσ = ${fmt(g)}×${fmt(dry)} + ${fmt(gs)}×${fmt(wet)} = ${fmt(g * dry + gs * wet)} kPa ; σv = ${fmt(s)} kPa`))
      top = bottom
    }
    if (top < z - 1e-9) throw new Error(`Les couches s’arrêtent à ${fmt(top)} m : ajoutez des couches jusqu’à ${fmt(z)} m.`)
    const u = 9.81 * Math.max(0, z - zw)
    return { summary: `σ′v = ${fmt(s - u)} kPa`, formula: 'σv = q + Σ γ·h ; u = γw·(z − zw) sous la nappe ; σ′v = σv − u (nappe au repos).', steps: [...steps, step('Pression interstitielle', `u = 9,81×${fmt(Math.max(0, z - zw))} = ${fmt(u)} kPa`)], results: [`σv = ${fmt(s)} kPa`, `u = ${fmt(u)} kPa`] }
  },
}
const rankine: Sheet = {
  group: 'soils', label: 'Poussée et butée des terres (Rankine)',
  fields: [n('H', 'Hauteur du mur H (m)', 4), n('g', 'Poids volumique γ (kN/m³)', 18), n('phi', 'Angle de frottement φ (°)', 30, 'min0'), n('c', 'Cohésion c (kPa)', 0, 'min0'), n('q', 'Surcharge q (kPa)', 10, 'min0')],
  run: ({ H, g, phi, c, q }) => {
    if (phi >= 60) throw new Error('φ doit être inférieur à 60°.')
    const Ka = Math.tan(rad(45 - phi / 2)) ** 2, Kp = 1 / Ka, p = (z: number) => Ka * (g * z + q) - 2 * c * Math.sqrt(Ka)
    const z0 = Math.min(H, Math.max(0, ((2 * c) / Math.sqrt(Ka) - q) / g)), a = Math.max(0, p(z0)), b = Math.max(0, p(H)), h = H - z0
    const Pa = ((a + b) / 2) * h, arm = a + b > 0 ? (h * (2 * a + b)) / (3 * (a + b)) : 0
    const Pp = 0.5 * Kp * g * H * H + Kp * q * H + 2 * c * Math.sqrt(Kp) * H
    return { summary: `Poussée Pa = ${fmt(Pa)} kN/m à ${fmt(arm)} m de la base`, formula: 'σ′h = Ka(γz + q) − 2c√Ka ; mur vertical lisse, sol horizontal, sans eau. La partie en traction est négligée.', steps: [step('Coefficients', `Ka = tan²(45 − φ/2) = ${fmt(Ka)} ; Kp = ${fmt(Kp)}`), step('Pressions actives', `en tête : ${fmt(p(0))} kPa ; au pied : ${fmt(p(H))} kPa`, z0 > 0 ? `zone tendue jusqu’à z0 = ${fmt(z0)} m` : 'pas de zone tendue'), step('Résultante', `Pa = ${fmt(Pa)} kN/m`)], results: [`Butée Pp = ${fmt(Pp)} kN/m (mobilisée seulement après un grand déplacement)`], warnings: ['L’eau derrière le mur n’est pas comptée.'] }
  },
}
export function bearingFactors(phi: number) {
  const t = Math.tan(rad(phi)), Nq = Math.exp(Math.PI * t) * Math.tan(rad(45 + phi / 2)) ** 2
  return { Nq, Nc: phi === 0 ? Math.PI + 2 : (Nq - 1) / t, Ng: 2 * (Nq + 1) * t }
}
const bearing: Sheet = {
  group: 'soils', label: 'Capacité portante d’une fondation superficielle',
  fields: [choice('shape', 'Semelle', [['strip', 'filante'], ['square', 'carrée'], ['circle', 'circulaire']]), n('B', 'Largeur ou diamètre B (m)', 2), n('D', 'Encastrement D (m)', 1, 'min0'), n('g', 'Poids volumique γ (kN/m³)', 18), n('phi', 'Angle de frottement φ (°)', 30, 'min0'), n('c', 'Cohésion c (kPa)', 0, 'min0'), n('F', 'Coefficient de sécurité', 3)],
  run: ({ B, D, g, phi, c, F }, t) => {
    if (phi > 45) throw new Error('φ doit être compris entre 0 et 45°.')
    if (!phi && !c) throw new Error('Sol sans frottement ni cohésion : pas de capacité portante à calculer.')
    const { Nq, Nc, Ng } = bearingFactors(phi), [sc, sg] = t.shape === 'strip' ? [1, 0.5] : t.shape === 'square' ? [1.3, 0.4] : [1.3, 0.3]
    const q = g * D, ult = sc * c * Nc + q * Nq + sg * g * B * Ng, adm = (ult - q) / F + q
    return { summary: `qult = ${fmt(ult)} kPa ; qadm = ${fmt(adm)} kPa`, formula: 'qult = sc·c·Nc + γD·Nq + sγ·γ·B·Ng ; Nq, Nc de Prandtl-Reissner, Nγ de Vesic, coefficients de forme de Terzaghi ; qadm = (qult − γD)/F + γD.', steps: [step('Facteurs', `Nc = ${fmt(Nc)} ; Nq = ${fmt(Nq)} ; Nγ = ${fmt(Ng)}`), step('Capacité ultime', `${fmt(sc)}×${fmt(c)}×${fmt(Nc)} + ${fmt(q)}×${fmt(Nq)} + ${fmt(sg)}×${fmt(g)}×${fmt(B)}×${fmt(Ng)} = ${fmt(ult)} kPa`), step('Admissible', `qadm = ${fmt(adm)} kPa`)], warnings: ['Charge verticale centrée, sol homogène, sans nappe. L’Eurocode 7 et les autres normes géotechniques ne sont pas appliqués.'] }
  },
}
const settlement: Sheet = {
  group: 'soils', label: 'Tassement de consolidation',
  fields: [n('H', 'Épaisseur de la couche H (m)', 4), n('e0', 'Indice des vides initial e0', 0.9), n('Cc', 'Indice de compression Cc', 0.3), n('Cs', 'Indice de recompression Cs', 0.05, 'min0'), n('s0', 'Contrainte effective initiale σ′0 (kPa)', 80), n('ds', 'Accroissement Δσ (kPa)', 60), n('sp', 'Contrainte de préconsolidation σ′p (kPa)', 80, 'pos', true)],
  run: ({ H, e0, Cc, Cs, s0, ds, sp }) => {
    const p = sp || s0
    if (p < s0) throw new Error('σ′p ne peut pas être inférieure à σ′0.')
    const end = s0 + ds, k = H / (1 + e0)
    const s = k * (end <= p ? Cs * Math.log10(end / s0) : Cs * Math.log10(p / s0) + Cc * Math.log10(end / p))
    return { summary: `Tassement = ${fmt(s * 1000)} mm`, formula: 's = H/(1+e0)·[Cs·log(σ′p/σ′0) + Cc·log((σ′0+Δσ)/σ′p)] (tassement primaire, une dimension).', steps: [step('État du sol', p > s0 ? `surconsolidé : σ′p = ${fmt(p)} kPa` : 'normalement consolidé'), step('Contrainte finale', `σ′0 + Δσ = ${fmt(end)} kPa`), step('Tassement', `s = ${fmt(s * 1000)} mm`)], warnings: ['Tassement immédiat et fluage non comptés ; la durée de consolidation n’est pas calculée.'] }
  },
}

// ---------- Probabilités et suites ----------
function choose(nn: number, k: number) { let r = 1n; for (let i = 1n; i <= BigInt(k); i++) r = (r * (BigInt(nn) - BigInt(k) + i)) / i; return r }
const big = (x: bigint) => { const s = x.toString(); return s.length <= 30 ? s : `${s[0]},${s.slice(1, 8)} × 10^${s.length - 1} (${s.length} chiffres)` }
const counting: Sheet = {
  group: 'proba', label: 'Dénombrement : factorielle, arrangements, combinaisons',
  fields: [n('n', 'n', 10, 'int'), n('k', 'k', 3, 'int')],
  run: ({ n: nn, k }) => {
    if (nn > 1000) throw new Error('n est limité à 1000.')
    if (k > nn) throw new Error('k ne peut pas dépasser n.')
    let f = 1n, a = 1n
    for (let i = 2; i <= nn; i++) f *= BigInt(i)
    for (let i = 0; i < k; i++) a *= BigInt(nn - i)
    const c = choose(nn, k)
    return { summary: `C(${nn}, ${k}) = ${big(c)}`, formula: 'n! ; A = n!/(n−k)! (ordre compté) ; C = n!/(k!(n−k)!) (ordre indifférent). Valeurs exactes.', steps: [step('Factorielle', `${nn}! = ${big(f)}`), step('Arrangements', `A(${nn}, ${k}) = ${big(a)}`), step('Combinaisons', `C = A/k! = ${big(c)}`)], results: [`${nn}! = ${big(f)}`, `A(${nn}, ${k}) = ${big(a)}`, `Avec répétition : ${nn}^${k} = ${big(BigInt(nn) ** BigInt(k))}`] }
  },
}
const logFact = (x: number) => { let s = 0; for (let i = 2; i <= x; i++) s += Math.log(i); return s }
const binomial: Sheet = {
  group: 'proba', label: 'Loi binomiale',
  fields: [n('n', 'Nombre d’essais n', 10, 'int'), n('p', 'Probabilité de succès p', 0.3, 'min0'), n('k', 'Nombre de succès k', 3, 'int')],
  run: ({ n: nn, p, k }) => {
    if (p > 1) throw new Error('p est compris entre 0 et 1.')
    if (nn > 100000 || k > nn) throw new Error('Il faut k ≤ n ≤ 100 000.')
    const pmf = (i: number) => p === 0 ? Number(i === 0) : p === 1 ? Number(i === nn) : Math.exp(logFact(nn) - logFact(i) - logFact(nn - i) + i * Math.log(p) + (nn - i) * Math.log1p(-p))
    let cum = 0
    for (let i = 0; i <= k; i++) cum += pmf(i)
    return { summary: `P(X = ${k}) = ${fmt(pmf(k), 6)}`, formula: 'P(X = k) = C(n,k)·pᵏ·(1−p)ⁿ⁻ᵏ.', steps: [step('Probabilité ponctuelle', `P(X = ${k}) = ${fmt(pmf(k), 6)}`), step('Cumul', `P(X ≤ ${k}) = ${fmt(cum, 6)}`)], results: [`P(X ≤ ${k}) = ${fmt(cum, 6)}`, `Espérance np = ${fmt(nn * p)} ; écart type = ${fmt(Math.sqrt(nn * p * (1 - p)))}`] }
  },
}
const poisson: Sheet = {
  group: 'proba', label: 'Loi de Poisson',
  fields: [n('l', 'Paramètre λ', 2), n('k', 'Nombre k', 3, 'int')],
  run: ({ l, k }) => {
    if (l > 1000 || k > 100000) throw new Error('λ ≤ 1000 et k ≤ 100 000.')
    const pmf = (i: number) => Math.exp(i * Math.log(l) - l - logFact(i))
    let cum = 0
    for (let i = 0; i <= k; i++) cum += pmf(i)
    return { summary: `P(X = ${k}) = ${fmt(pmf(k), 6)}`, formula: 'P(X = k) = λᵏ·e^(−λ)/k!.', steps: [step('Probabilité ponctuelle', `${fmt(pmf(k), 6)}`), step('Cumul', `P(X ≤ ${k}) = ${fmt(cum, 6)}`)], results: [`P(X ≤ ${k}) = ${fmt(cum, 6)}`, `Espérance = variance = ${fmt(l)}`] }
  },
}
/** Fonction de répartition de la loi normale centrée réduite (intégration de Simpson). */
export function phi(z: number) {
  const x = Math.min(Math.abs(z), 10), steps = 2000, h = x / steps
  let s = 0
  for (let i = 0; i <= steps; i++) s += (i === 0 || i === steps ? 1 : i % 2 ? 4 : 2) * Math.exp(-((i * h) ** 2) / 2)
  const half = (s * h) / 3 / Math.sqrt(2 * Math.PI)
  return z >= 0 ? 0.5 + half : 0.5 - half
}
const normal: Sheet = {
  group: 'proba', label: 'Loi normale',
  fields: [n('mu', 'Moyenne μ', 30, 'any'), n('s', 'Écart type σ', 4), n('a', 'De a', 25, 'any'), n('b', 'à b', 35, 'any')],
  run: ({ mu, s, a, b }) => {
    if (a > b) throw new Error('a doit être inférieur à b.')
    const za = (a - mu) / s, zb = (b - mu) / s, p = phi(zb) - phi(za)
    return { summary: `P(${fmt(a)} ≤ X ≤ ${fmt(b)}) = ${fmt(p, 5)}`, formula: 'Z = (X − μ)/σ suit la loi normale centrée réduite.', steps: [step('Centrer et réduire', `za = ${fmt(za)} ; zb = ${fmt(zb)}`), step('Table', `Φ(zb) = ${fmt(phi(zb), 5)} ; Φ(za) = ${fmt(phi(za), 5)}`)], results: [`P(X < a) = ${fmt(phi(za), 5)}`, `P(X > b) = ${fmt(1 - phi(zb), 5)}`] }
  },
}
const sequence: Sheet = {
  group: 'proba', label: 'Suites arithmétiques et géométriques',
  fields: [choice('type', 'Type', [['ar', 'arithmétique'], ['geo', 'géométrique']]), n('u', 'Premier terme u0', 2, 'any'), n('r', 'Raison r', 3, 'any'), n('n', 'Rang n', 10, 'int')],
  run: ({ u, r, n: nn }, t) => {
    if (nn > 10000) throw new Error('n est limité à 10 000.')
    const ar = t.type === 'ar', term = (i: number) => (ar ? u + i * r : u * r ** i)
    const sum = ar ? ((nn + 1) * (u + term(nn))) / 2 : r === 1 ? (nn + 1) * u : (u * (1 - r ** (nn + 1))) / (1 - r)
    if (!Number.isFinite(term(nn)) || !Number.isFinite(sum)) throw new Error('Valeur trop grande pour être affichée.')
    return { summary: `u${nn} = ${fmt(term(nn), 8)}`, formula: ar ? 'uₙ = u0 + n·r ; S = (n+1)(u0 + uₙ)/2.' : 'uₙ = u0·rⁿ ; S = u0(1 − rⁿ⁺¹)/(1 − r).', steps: [step('Premiers termes', [0, 1, 2, 3, 4].map((i) => fmt(term(i))).join(' ; ')), step('Terme général', `u${nn} = ${fmt(term(nn), 8)}`), step('Somme de u0 à uₙ', `S = ${fmt(sum, 8)}`)], results: [`Somme u0 + … + u${nn} = ${fmt(sum, 8)}`, ...(!ar && Math.abs(r) < 1 ? [`Limite de la somme : ${fmt(u / (1 - r), 8)}`] : [])] }
  },
}

export const SHEETS: Record<string, Sheet> = {
  axial, bending, torsion, shearStress, buckling, mohr, inertia, solids, frame,
  flow, wall, bernoulli, headloss, channel, stresses, rankine, bearing, settlement,
  counting, binomial, poisson, normal, sequence,
}

export function solveSheet(id: string, values: Record<string, string>): SheetResult {
  const sheet = SHEETS[id]
  const v: Record<string, number> = {}, t: Record<string, string> = {}
  for (const f of sheet.fields) {
    const raw = (values[f.key] ?? '').trim()
    if (f.kind === 'choice') { t[f.key] = raw || f.example; continue }
    if (!raw) {
      if (!f.optional) throw new Error(`${f.label} : case vide.`)
      v[f.key] = 0; t[f.key] = ''
      continue
    }
    if (f.kind === 'table') { t[f.key] = raw; continue }
    const x = Number(raw.replace(/\s/g, '').replace(',', '.').replace('−', '-'))
    if (!Number.isFinite(x)) throw new Error(`${f.label} : ce n’est pas un nombre.`)
    if ((f.kind === 'pos' && x <= 0) || (f.kind === 'min0' && x < 0)) throw new Error(`${f.label} : entrez un nombre ${f.kind === 'pos' ? 'positif' : 'positif ou nul'}.`)
    if (f.kind === 'int' && (!Number.isInteger(x) || x < 0)) throw new Error(`${f.label} : entrez un entier positif ou nul.`)
    v[f.key] = x
  }
  const out = sheet.run(v, t)
  return { summary: out.summary, method: sheet.label, formula: out.formula, steps: out.steps, results: out.results ?? [], checks: out.checks ?? [], note: [...(out.warnings ?? []), 'Outil d’étude : vérifie les hypothèses avant tout usage réel.'].join(' '), detailed: true, frame: out.frame }
}
