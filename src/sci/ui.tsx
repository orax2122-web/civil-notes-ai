import type { ReactNode } from 'react'
import { saveFile } from '../files'
import { resultText, textPdf } from './pdf'
import type { Step } from './linear'

export type Level = 1 | 2 | 3

/** Fraction affichée l'une au-dessus de l'autre quand la valeur est un simple quotient. */
export function Frac({ value }: { value: string }) {
  const m = value.match(/^(−?)(\d+)\/(\d+)$/)
  return m ? <span className="frac-wrap">{m[1]}<span className="frac"><span>{m[2]}</span><span>{m[3]}</span></span></span> : <>{value}</>
}

export function Table({ rows, head }: { rows: string[][]; head?: string[] }) {
  return (
    <div className="matrix"><table>
      {head && <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>}
      <tbody>{rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j}><Frac value={v} /></td>)}</tr>)}</tbody>
    </table></div>
  )
}

export function Steps({ steps }: { steps: Step[] }) {
  return (
    <ol className="sci-steps">
      {steps.map((s, i) => (
        <li key={i}>
          <b>{i + 1}. {s.title}</b>
          {s.matrix && <Table rows={s.matrix} />}
          {s.lines?.map((l, k) => <div key={k}>{l}</div>)}
        </li>
      ))}
    </ol>
  )
}

export function Levels({ level, onChange }: { level: Level; onChange(l: Level): void }) {
  return (
    <div className="sci-levels" role="group" aria-label="Niveau de détail">
      {([[1, 'Résultat'], [2, 'Méthode'], [3, 'Démonstration complète']] as [Level, string][]).map(([n, label]) => (
        <button key={n} aria-pressed={level === n} onClick={() => onChange(n)}>{label}</button>
      ))}
    </div>
  )
}

export function Keys({ keys, onPress, onErase }: { keys: string[]; onPress(text: string): void; onErase(): void }) {
  const insert: Record<string, string> = { '√': 'sqrt(', 'π': 'pi' }
  return (
    <div className="sci-keys" aria-label="Clavier mathématique">
      {keys.map((k) => <button key={k} onPointerDown={(e) => e.preventDefault()} onClick={() => onPress(insert[k] ?? k)}>{k}</button>)}
      <button aria-label="Effacer un caractère" onPointerDown={(e) => e.preventDefault()} onClick={onErase}>⌫</button>
    </div>
  )
}

export function Actions({ text, onInsert, onNotice, children }: { text(): string; onInsert?(t: string): void; onNotice(m: string): void; children?: ReactNode }) {
  return (
    <div className="sci-row">
      <button onClick={() => navigator.clipboard.writeText(text()).then(() => onNotice('Résultat copié.'), () => onNotice('Copie impossible ici.'))}>Copier le résultat</button>
      {onInsert && <button onClick={() => onInsert(text())}>Insérer dans la page</button>}
      <button onClick={(e) => {
        const box = e.currentTarget.closest<HTMLElement>('.sci-result')!
        // Le contenu affiché est lu avant l'ouverture de la fenêtre de choix.
        const content = `${text()}\n\n----------\n\n${resultText(box)}`
        saveFile('demonstration.pdf', () => textPdf(content)).then(onNotice, () => onNotice('Export PDF impossible.'))
      }}>Exporter en PDF</button>
      {children}
    </div>
  )
}
