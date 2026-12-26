import { useState } from 'react'
import { beamDiagram, sectionDrawing, trussDrawing } from './draw'
import { fmt, parseNumber, type Load } from './math'
import { circleSection, continuousReport, rectSection, sectionReport, shapeRects, solveContinuous, solveTruss, trussReport, type Continuous, type Rect, type Shape, type Truss } from './structures'
import type { Result } from './Tools'

type Props = { run(fn: () => Result): void; stale(): void }
/** Inertie de la dernière section calculée, proposée dans les calculs de poutre. */
export const lastSection = { I: 0 }

const need = (s: string, label: string) => {
  const v = parseNumber(s)
  if (v === undefined) throw new Error(`Donnée insuffisante : ${label}.`)
  return v
}
/** Une ligne par élément ; valeurs séparées par des espaces. */
const lines = (text: string, count: number, label: string) => text.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
  const parts = l.split(/[\s;]+/)
  if (parts.length !== count) throw new Error(`${label} : « ${l} » doit contenir ${count} valeurs.`)
  return parts
})

const SHAPES: Record<Shape | 'free', [string, string[]]> = {
  rect: ['Rectangle plein', ['b', 'h']], hollow: ['Rectangle creux', ['b', 'h', 't']], circle: ['Cercle plein', ['D']], tube: ['Tube rond', ['D', 't']],
  I: ['Profil en I', ['b', 'h', 'tw', 'tf']], T: ['Profil en T', ['b', 'h', 'tw', 'tf']], free: ['Section composée de rectangles', []],
}
const NAMES: Record<string, string> = { b: 'Largeur b', h: 'Hauteur h', t: 'Épaisseur t', D: 'Diamètre D', tw: 'Âme tw', tf: 'Semelle tf' }

export function SectionForm({ run, stale }: Props) {
  const [shape, setShape] = useState<keyof typeof SHAPES>('rect')
  const [dims, setDims] = useState<Record<string, string>>({})
  const [free, setFree] = useState('')
  return (
    <>
      <h2>Sections et moment d’inertie</h2>
      <label>Forme<select aria-label="Forme" value={shape} onChange={(e) => { setShape(e.target.value as Shape); stale() }}>
        {Object.entries(SHAPES).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}
      </select></label>
      {SHAPES[shape][1].map((key) => <label key={key}>{NAMES[key]} (mm)<input inputMode="decimal" aria-label={NAMES[key]} value={dims[key] ?? ''} onChange={(e) => setDims({ ...dims, [key]: e.target.value })} /></label>)}
      {shape === 'free' && (
        <>
          <label className="area">Rectangles<textarea aria-label="Rectangles" rows={4} value={free} placeholder={'200 20 0 0\n20 260 90 20'} onChange={(e) => setFree(e.target.value)} /></label>
          <p>Une ligne par rectangle : largeur, hauteur, x et y de son coin bas gauche (mm).</p>
        </>
      )}
      <button type="button" onClick={() => run(() => {
        const d = Object.fromEntries(SHAPES[shape][1].map((key) => [key, need(dims[key] ?? '', NAMES[key])]))
        let rects: Rect[] | null = null
        if (shape === 'free') rects = lines(free, 4, 'Rectangles').map((p) => { const [b, h, x, y] = p.map((v) => need(v, 'nombre invalide')); return { b, h, x, y } })
        else if (shape !== 'circle' && shape !== 'tube') rects = shapeRects(shape, d)
        const section = rects ? rectSection(rects) : circleSection(d.D, shape === 'tube' ? d.t : undefined)
        lastSection.I = section.Ix / 1e4
        const title = SHAPES[shape][0] + SHAPES[shape][1].map((key) => ` ${key}=${fmt(d[key])}`).join('') + (shape === 'free' ? '' : ' (mm)')
        return { name: 'section', image: sectionDrawing(rects, section, shape === 'circle' || shape === 'tube' ? d : undefined), text: sectionReport(title, section) }
      })}>Calculer</button>
    </>
  )
}

export function ContinuousForm({ run }: Props) {
  const [L, setL] = useState('')
  const [supports, setSupports] = useState('')
  const [loads, setLoads] = useState('')
  const [E, setE] = useState('')
  const [I, setI] = useState('')
  return (
    <>
      <h2>Poutre hyperstatique ou continue</h2>
      <label>Longueur totale (m)<input inputMode="decimal" aria-label="Longueur totale" value={L} onChange={(e) => setL(e.target.value)} /></label>
      <label className="area">Appuis<textarea aria-label="Appuis" rows={3} value={supports} placeholder={'0 a\n4 a\n8 a'} onChange={(e) => setSupports(e.target.value)} /></label>
      <p>Un appui par ligne : position puis <b>a</b> (appui simple) ou <b>e</b> (encastrement).</p>
      <label className="area">Charges<textarea aria-label="Charges" rows={3} value={loads} placeholder={'q 10 0 8\nP 20 2'} onChange={(e) => setLoads(e.target.value)} /></label>
      <p><b>q</b> valeur début fin (kN/m) · <b>P</b> valeur position (kN) · <b>C</b> valeur position (kN·m, antihoraire). Charges vers le bas positives.</p>
      <div className="pair">
        <label>E (GPa)<input inputMode="decimal" aria-label="Module E" value={E} onChange={(e) => setE(e.target.value)} /></label>
        <label>I (cm⁴)<input inputMode="decimal" aria-label="Inertie I" value={I} onChange={(e) => setI(e.target.value)} /></label>
      </div>
      {lastSection.I > 0 && <button type="button" onClick={() => setI(String(+lastSection.I.toPrecision(5)))}>Utiliser I = {fmt(lastSection.I)} cm⁴ (dernière section)</button>}
      <button type="button" onClick={() => run(() => {
        const beam: Continuous = {
          L: need(L, 'longueur'), E: parseNumber(E), I: parseNumber(I),
          supports: supports.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
            const m = /^(\S+)[\s;]+([ae])$/i.exec(l)
            if (!m) throw new Error(`Appui « ${l} » : écrivez la position puis a ou e.`)
            return { x: need(m[1], 'position d’appui'), fixed: m[2].toLowerCase() === 'e' }
          }),
          loads: loads.split('\n').map((l) => l.trim()).filter(Boolean).map((l): Load => {
            const [kind, ...v] = l.split(/[\s;]+/)
            const nums = v.map((x) => need(x, `nombre invalide dans « ${l} »`))
            if (/^q$/i.test(kind) && nums.length === 3) return { kind: 'uniform', value: nums[0], a: nums[1], b: nums[2] }
            if (/^p$/i.test(kind) && nums.length === 2) return { kind: 'point', value: nums[0], a: nums[1] }
            if (/^c$/i.test(kind) && nums.length === 2) return { kind: 'moment', value: nums[0], a: nums[1] }
            throw new Error(`Charge « ${l} » non comprise.`)
          }),
        }
        const s = solveContinuous(beam)
        return { name: 'poutre-continue', image: beamDiagram({ type: 'simple', L: beam.L, loads: beam.loads }, s, s.reactions), text: continuousReport(beam, s) }
      })}>Calculer</button>
    </>
  )
}

export function TrussForm({ run }: Props) {
  const [nodes, setNodes] = useState('')
  const [bars, setBars] = useState('')
  const [supports, setSupports] = useState('')
  const [loads, setLoads] = useState('')
  const area = (label: string, value: string, set: (v: string) => void, placeholder: string, help: string) => (
    <>
      <label className="area">{label}<textarea aria-label={label} rows={3} value={value} placeholder={placeholder} onChange={(e) => set(e.target.value)} /></label>
      <p>{help}</p>
    </>
  )
  return (
    <>
      <h2>Treillis</h2>
      {area('Nœuds', nodes, setNodes, '0 0\n4 0\n2 2', 'Un nœud par ligne : x y (m). Ils sont numérotés 1, 2, 3…')}
      {area('Barres', bars, setBars, '1 2\n2 3\n1 3', 'Les deux nœuds reliés par chaque barre.')}
      {area('Appuis', supports, setSupports, '1 a\n2 rh', 'Nœud puis a (articulation), rh (rouleau sur sol horizontal) ou rv (rouleau sur mur vertical).')}
      {area('Charges', loads, setLoads, '3 0 10', 'Nœud, Fx (vers la droite), Fy (vers le bas), en kN.')}
      <button type="button" onClick={() => run(() => {
        const num = (s: string) => need(s, `« ${s} » n’est pas un nombre`)
        const truss: Truss = {
          nodes: lines(nodes, 2, 'Nœuds').map((p) => [num(p[0]), num(p[1])]),
          bars: lines(bars, 2, 'Barres').map((p) => [num(p[0]) - 1, num(p[1]) - 1]),
          supports: lines(supports, 2, 'Appuis').map(([node, t]) => {
            if (!/^(a|rh|rv)$/i.test(t)) throw new Error(`Appui « ${t} » : a, rh ou rv.`)
            return { node: num(node) - 1, x: t.toLowerCase() !== 'rh', y: t.toLowerCase() !== 'rv' }
          }),
          loads: lines(loads, 3, 'Charges').map((p) => ({ node: num(p[0]) - 1, fx: num(p[1]), fy: num(p[2]) })),
        }
        const r = solveTruss(truss)
        return { name: 'treillis', image: trussDrawing(truss, r), text: trussReport(truss, r) }
      })}>Calculer</button>
    </>
  )
}
