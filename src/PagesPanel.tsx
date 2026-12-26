/** Miniatures de toutes les pages du cahier : on les fait défiler au doigt et on touche celle voulue. */
import { useEffect, useRef } from 'react'
import { Thumb } from './Home'
import type { Page } from './model'

interface Props { pages: Page[]; current: string; onOpen(id: string): void; onClose(): void }

export function PagesPanel({ pages, current, onOpen, onClose }: Props) {
  const list = useRef<HTMLDivElement>(null)
  // La page ouverte reste visible dans la liste, sans déplacer celle-ci quand c'est déjà le cas.
  useEffect(() => { list.current?.querySelector('[aria-current=page]')?.scrollIntoView({ block: 'nearest' }) }, [current, pages.length])
  return (
    <nav className="pages-panel" aria-label="Pages du document">
      <div className="pages-head">
        <b>{pages.length} pages</b>
        <button aria-label="Fermer le volet des pages" onClick={onClose}>✕</button>
      </div>
      <div className="pages-list" ref={list}>
        {pages.map((p, i) => (
          <button key={p.id} aria-label={`Aller à la page ${i + 1}`} aria-current={p.id === current ? 'page' : undefined} onClick={() => onOpen(p.id)}>
            <Thumb page={p} />
            <small>{i + 1}{p.bookmark ? <span style={{ color: p.bookmark.color }}> ▮</span> : null}{p.title ? ` · ${p.title}` : ''}</small>
          </button>
        ))}
      </div>
    </nav>
  )
}
