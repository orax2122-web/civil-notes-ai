import { useState } from 'react'
import { calculate, show, type Angle, type Format } from './calc'

interface Line { expr: string; value: number }
// Mémoire et historique conservés quand on ferme la calculatrice (jusqu'à la fermeture de l'application).
const saved = { history: [] as Line[], memory: 0, angle: 'DEG' as Angle, format: 'NORM' as Format }

/** [libellé, texte ajouté] */
type Key = [string, string]
const k = (label: string, add = label): Key => [label, add]

function scientific(second: boolean, hyp: boolean): Key[] {
  const trig = (name: string) => {
    const f = (second ? 'a' : '') + name + (hyp ? 'h' : '')
    return k(name + (hyp ? 'h' : '') + (second ? '⁻¹' : ''), f + '(')
  }
  return [
    k('2nd', ''), k('hyp', ''), trig('sin'), trig('cos'), trig('tan'), k('π'),
    second ? k('x³', '³') : k('x²', '²'), k('xʸ', '^'), second ? k('∛', '∛(') : k('√', '√('), k('ˣ√y', 'ˣ√'), second ? k('eˣ', 'e^(') : k('ln', 'ln('), second ? k('10ˣ', '10^(') : k('log', 'log('),
    k('x!', '!'), k('nCr', ' nCr '), k('nPr', ' nPr '), k('1/x', '^(−1)'), k('|x|', 'abs('), k('%'),
    k('('), k(')'), k('e'), second ? k('MC', '') : k('MR', ''), k('M+', ''), k('M−', ''),
  ]
}
const PAD: Key[] = [
  k('7'), k('8'), k('9'), k('⌫', ''), k('C', ''),
  k('4'), k('5'), k('6'), k('×'), k('÷'),
  k('1'), k('2'), k('3'), k('+'), k('−'),
  k('0'), k(','), k('EXP', 'ᴇ'), k('Ans'), k('=', ''),
]

/** Calculatrice flottante : la page reste utilisable à côté. */
export function Calculator({ onInsert, onClose }: { onInsert?(text: string): void; onClose(): void }) {
  const [expr, setExpr] = useState('')
  const [result, setResult] = useState<Line | null>(null)
  const [error, setError] = useState('')
  const [second, setSecond] = useState(false)
  const [hyp, setHyp] = useState(false)
  const [, redraw] = useState(0)
  const set = (patch: Partial<typeof saved>) => { Object.assign(saved, patch); redraw((n) => n + 1) }
  const ans = saved.history[0]?.value ?? 0

  const change = (next: string) => { setExpr(next); setResult(null); setError('') }
  const evaluate = () => calculate(expr, saved.angle, ans)
  const equals = () => {
    if (!expr.trim()) return
    try {
      const line = { expr, value: evaluate() }
      setResult(line); setError('')
      set({ history: [line, ...saved.history].slice(0, 20) })
    } catch (e) { setResult(null); setError((e as Error).message) }
  }
  const memorize = (sign: number) => {
    try { set({ memory: saved.memory + sign * (result ? result.value : evaluate()) }); setError('') }
    catch (e) { setError((e as Error).message) }
  }
  function insert(add: string) {
    // Après « = », un opérateur continue le calcul, un chiffre en commence un nouveau.
    if (result) return change((/^([+−×÷^²³!%]|ˣ√| n[CP]r )/.test(add) ? 'Ans' : '') + add)
    change(expr + add)
  }
  function press([label, add]: Key) {
    if (label === '2nd') return setSecond(!second)
    if (label === 'hyp') return setHyp(!hyp)
    if (label === '=') return equals()
    if (label === 'C') return change('')
    if (label === '⌫') return change(expr.replace(/(a?(sin|cos|tan)h?\(|(ln|log|abs|√|∛|e\^|10\^)\(|\^\(−1\)| n[CP]r |Ans|ˣ√|.)$/, ''))
    if (label === 'MC') return set({ memory: 0 })
    if (label === 'MR') return insert(saved.memory < 0 ? `(${show(saved.memory)})` : show(saved.memory))
    if (label === 'M+') return memorize(1)
    if (label === 'M−') return memorize(-1)
    insert(add)
    setSecond(false)
  }
  const button = (key: Key) => (
    <button key={key[0]} aria-pressed={key[0] === '2nd' ? second : key[0] === 'hyp' ? hyp : undefined}
      className={key[0] === '=' ? 'primary' : /^[0-9,]$/.test(key[0]) ? 'digit' : ''} onClick={() => press(key)}>{key[0]}</button>
  )
  const next = <T,>(list: T[], v: T) => list[(list.indexOf(v) + 1) % list.length]

  return (
    <div className="calc" role="dialog" aria-label="Calculatrice scientifique">
      <div className="calc-head">
        <b>Calculatrice</b>
        {saved.memory !== 0 && <small title={show(saved.memory)}>M</small>}
        <button title="Unité des angles" onClick={() => { set({ angle: next<Angle>(['DEG', 'RAD', 'GRAD'], saved.angle) }); setResult(null) }}>{saved.angle}</button>
        <button title="Affichage : normal, scientifique, ingénieur" onClick={() => set({ format: next<Format>(['NORM', 'SCI', 'ING'], saved.format) })}>{saved.format}</button>
        <button aria-label="Fermer la calculatrice" onClick={onClose}>✕</button>
      </div>
      {saved.history.length > 0 && (
        <div className="history" aria-label="Historique">
          {saved.history.map((h, i) => <button key={i} title="Reprendre ce calcul" onClick={() => change(h.expr)}>{h.expr} = {show(h.value, saved.format)}</button>)}
        </div>
      )}
      <input aria-label="Calcul" inputMode="none" autoCapitalize="off" value={expr} onChange={(e) => change(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && equals()} />
      <output data-testid="calc-result" className={error ? 'error' : ''}>{error || (result ? '= ' + show(result.value, saved.format) : ' ')}</output>
      <div className="keys">
        <div className="sci">{scientific(second, hyp).map(button)}</div>
        <div className="pad">{PAD.map(button)}</div>
      </div>
      {onInsert && <button disabled={!result} onClick={() => onInsert(`${result!.expr} = ${show(result!.value, saved.format)}${saved.angle !== 'DEG' && /sin|cos|tan/.test(result!.expr) ? ` (${saved.angle})` : ''}`)}>Insérer dans la page</button>}
    </div>
  )
}
