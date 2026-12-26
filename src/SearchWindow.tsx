import { useState } from 'react'
import { fold, search, type Library } from './model'

/** Met le mot trouvé en évidence, sans tenir compte des accents ni des majuscules. */
function Highlight({ text, word }: { text: string; word: string }) {
  const at = fold(text).indexOf(fold(word))
  return at < 0 ? <>{text}</> : <>{text.slice(0, at)}<mark>{text.slice(at, at + word.length)}</mark>{text.slice(at + word.length)}</>
}

interface Props { library: Library; notebookId: string; currentPage: string; query: string; setQuery(q: string): void; onOpen(pageId: string): void; onClose(): void }

/** Fenêtre flottante : elle reste ouverte pendant qu'on parcourt les résultats. */
export function SearchWindow({ library, notebookId, currentPage, query, setQuery, onOpen, onClose }: Props) {
  const [here, setHere] = useState(false)
  const word = query.trim()
  const results = search(library, word).filter((r) => !here || r.notebook.id === notebookId)
  return (
    <div className="search-window" role="dialog" aria-label="Recherche">
      <div className="calc-head">
        <b>Recherche</b>
        <button aria-label="Fermer la recherche" onClick={onClose}>✕</button>
      </div>
      <input type="search" autoFocus aria-label="Mot-clé" placeholder="Mot-clé à chercher" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && onClose()} />
      <label><input type="checkbox" checked={here} onChange={(e) => setHere(e.target.checked)} /> Dans ce cahier seulement</label>
      <p role="status">{word ? `${results.length} page(s) trouvée(s)` : 'Titres, texte tapé, commentaires et documents importés. L’écriture à la main n’est pas lue.'}</p>
      <div className="search-results">
        {results.map((r) => (
          <button key={r.page.id} className="result" aria-current={r.page.id === currentPage ? 'page' : undefined} onClick={() => onOpen(r.page.id)}>
            <b>{r.notebook.name}</b> · page {r.notebook.pageIds.indexOf(r.page.id) + 1}
            <small><Highlight text={r.excerpt} word={word} /></small>
          </button>
        ))}
      </div>
    </div>
  )
}
