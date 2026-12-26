import { useEffect, useMemo, useRef, useState } from 'react'
import { getAsset } from './db'
import type { SheetData } from './model'
import { drawChart, type Chart } from './office/chart'
import { applyEdits, colName, readCsv, readXlsx, splitRef, toCsv, writeXlsx, type Sheet } from './office/xlsx'
import { saveFile } from './files'

const MAX_ROWS = 1000, MAX_COLS = 60

export const isCsv = (s: SheetData) => /\.csv$/i.test(s.name)
export const decodeText = (data: ArrayBuffer) => {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(data) }
  catch { return new TextDecoder('windows-1252').decode(data) } // CSV enregistré par Excel sous Windows
}

function ChartView({ chart }: { chart: Chart }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current!
    cv.width = 1120; cv.height = 640
    const c = cv.getContext('2d')!
    c.scale(2, 2)
    drawChart(c, chart, 0, 0, 560, 320)
  }, [chart])
  return <canvas ref={ref} className="chart" role="img" aria-label={`Graphique ${chart.title}`} />
}

export function SheetView({ sheet, onChange, onNotice }: { sheet: SheetData; onChange(s: SheetData): void; onNotice(s: string): void }) {
  const [original, setOriginal] = useState<Sheet[] | null>(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState(0)
  const [ref, setRef] = useState('A1')
  const [draft, setDraft] = useState<string | null>(null)
  const [filter, setFilter] = useState('')

  useEffect(() => {
    let stop = false
    setOriginal(null); setError(''); setTab(0); setRef('A1')
    getAsset(sheet.source).then(async (a) => {
      if (!a) throw new Error('Fichier introuvable')
      const sheets = isCsv(sheet) ? [readCsv(decodeText(a.data))] : await readXlsx(a.data)
      if (!stop) setOriginal(sheets)
    }).catch((e) => !stop && setError((e as Error).message))
    return () => { stop = true }
  }, [sheet.source])

  const sheets = useMemo(() => original && applyEdits(original, sheet.edits), [original, sheet.edits])
  if (error) return <p className="loading">{error}</p>
  if (!sheets) return <p className="loading">Lecture du classeur…</p>
  const s = sheets[tab]
  const cell = s.cells.get(ref)
  const input = sheet.edits[s.name]?.[ref] ?? (cell ? (cell.f ? '=' + cell.f : cell.num !== undefined ? String(cell.num) : cell.v) : '')
  const comment = sheet.comments[s.name]?.[ref] ?? ''

  const commit = () => {
    if (draft === null || draft === input) return setDraft(null)
    onChange({ ...sheet, edits: { ...sheet.edits, [s.name]: { ...sheet.edits[s.name], [ref]: draft } } })
    setDraft(null)
  }
  const restore = () => {
    const mine = { ...sheet.edits[s.name] }
    delete mine[ref]
    onChange({ ...sheet, edits: { ...sheet.edits, [s.name]: mine } })
    setDraft(null)
  }

  async function exportFile(kind: 'xlsx' | 'csv') {
    try {
      const base = sheet.name.replace(/\.\w+$/, '')
      if (kind === 'csv') return onNotice(await saveFile(`${base}-${s.name}.csv`, new Blob([toCsv(s)], { type: 'text/csv' })))
      const a = (await getAsset(sheet.source))!
      const out = await writeXlsx(a.data, sheet.edits)
      onNotice(await saveFile(`${base}-modifie.xlsx`, new Blob([out as BlobPart])))
    } catch {
      onNotice("L'export a échoué.")
    }
  }

  // Cellules fusionnées : la première porte la taille, les autres sont masquées.
  const spans = new Map<string, { rowSpan: number; colSpan: number }>(), hidden = new Set<string>()
  if (!filter) for (const m of s.merges) {
    const [a, b] = m.split(':').map(splitRef)
    spans.set(colName(a.c) + (a.r + 1), { rowSpan: b.r - a.r + 1, colSpan: b.c - a.c + 1 })
    for (let r = a.r; r <= Math.min(b.r, MAX_ROWS); r++) for (let c = a.c; c <= Math.min(b.c, MAX_COLS); c++) if (r !== a.r || c !== a.c) hidden.add(colName(c) + (r + 1))
  }
  const cols = Math.min(Math.max(s.cols + 2, 8), MAX_COLS)
  let rows = Array.from({ length: Math.min(Math.max(s.rows + 3, 20), MAX_ROWS) }, (_, i) => i)
  if (filter) {
    const q = filter.toLowerCase()
    // La première ligne (titres) reste visible.
    rows = rows.filter((r) => r === 0 || Array.from({ length: cols }, (_, c) => s.cells.get(colName(c) + (r + 1))?.v ?? '').some((v) => v.toLowerCase().includes(q)))
  }

  return (
    <div className="sheet">
      <div className="sheet-bar">
        {sheets.map((x, i) => <button key={x.name} aria-pressed={i === tab} onClick={() => { setTab(i); setRef('A1'); setDraft(null) }}>{x.name}</button>)}
        <input type="search" aria-label="Filtrer les lignes" placeholder="Filtrer les lignes" value={filter} onChange={(e) => setFilter(e.target.value)} />
        {!isCsv(sheet) && <button onClick={() => exportFile('xlsx')}>Exporter XLSX</button>}
        <button onClick={() => exportFile('csv')}>Exporter CSV</button>
      </div>
      <div className="sheet-bar">
        <b data-testid="ref">{ref}</b>
        <input className="formula" aria-label="Contenu de la cellule" value={draft ?? input} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />
        {ref in (sheet.edits[s.name] ?? {}) && <button onClick={restore}>Rétablir la cellule</button>}
        <input aria-label="Commentaire de la cellule" placeholder="Commentaire" value={comment} onChange={(e) => onChange({ ...sheet, comments: { ...sheet.comments, [s.name]: { ...sheet.comments[s.name], [ref]: e.target.value } } })} />
      </div>
      <div className="sheet-scroll">
        <table>
          <thead><tr><th />{Array.from({ length: cols }, (_, c) => <th key={c} style={{ minWidth: s.widths[c] ?? 80 }}>{colName(c)}</th>)}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r}>
                <th>{r + 1}</th>
                {Array.from({ length: cols }, (_, c) => {
                  const id = colName(c) + (r + 1), x = s.cells.get(id)
                  if (hidden.has(id)) return null
                  const note = sheet.comments[s.name]?.[id]
                  return (
                    <td key={c} {...spans.get(id)} data-ref={id} title={note || (x?.f ? '=' + x.f : undefined)}
                      className={[id === ref && 'on', x?.num !== undefined && 'num', x?.f && 'fx', note && 'note'].filter(Boolean).join(' ')}
                      onClick={() => { commit(); setRef(id) }}>
                      {x ? (x.v === '' && x.f ? '=' + x.f : x.v) : ''}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {(s.rows > MAX_ROWS || s.cols > MAX_COLS) && <p>Affichage limité à {MAX_ROWS} lignes et {MAX_COLS} colonnes. L’export conserve tout.</p>}
        {s.charts.map((ch, i) => <ChartView key={tab + '-' + i} chart={ch} />)}
        {s.charts.length > 0 && <p>Les graphiques montrent les valeurs enregistrées par Excel.</p>}
      </div>
    </div>
  )
}
