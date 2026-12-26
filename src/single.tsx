/**
 * Une seule fenêtre écrit à la fois. Sans cela, deux fenêtres (Chrome et l'application installée)
 * s'écrasent mutuellement les pages. La dernière ouverte prend la main, après que l'autre a fini d'enregistrer.
 */
import { useEffect, useState, type ReactNode } from 'react'

const NAME = 'civil-notes-window'
let owner = true
let flush: () => Promise<void> = async () => {}

/** Faux dès qu'une autre fenêtre a pris la main : plus rien ne doit être écrit. */
export const isOwner = () => owner
/** L'application indique comment terminer ses enregistrements avant de céder la place. */
export const beforeHandOver = (fn: () => Promise<void>) => { flush = fn }

export function SingleWindow({ children }: { children: ReactNode }) {
  const [state, setState] = useState<'waiting' | 'active' | 'moved'>('waiting')

  useEffect(() => {
    // Navigateur trop ancien ou page encadrée qui l'interdit : on continue sans la protection.
    if (!navigator.locks || typeof BroadcastChannel === 'undefined') return setState('active')
    let channel: BroadcastChannel
    try { channel = new BroadcastChannel(NAME) } catch { return setState('active') }
    let release: (() => void) | undefined, timer = 0
    const lose = () => { owner = false; setState('moved') }
    const hold = () => new Promise<void>((done) => {
      clearTimeout(timer)
      release = done
      owner = true
      setState('active')
    })
    const ask = (options: LockOptions) =>
      navigator.locks.request(NAME, options, hold).catch(() => {
        // Verrou repris de force par une autre fenêtre, ou indisponible ici.
        if (release) lose()
        else setState('active')
      })
    channel.onmessage = async () => {
      if (!release || !owner) return
      await flush().catch(() => {})
      lose()
      release()
    }
    channel.postMessage('mon tour')
    const waiting = new AbortController()
    // Une fenêtre endormie ne répond pas : après quelques secondes, on reprend la main.
    timer = window.setTimeout(() => { waiting.abort(); ask({ steal: true }) }, 8000)
    navigator.locks.request(NAME, { signal: waiting.signal }, hold).catch((e) => {
      if (waiting.signal.aborted && !release) return
      if (release) lose()
      else { console.warn(e); setState('active') }
    })
    return () => { clearTimeout(timer); waiting.abort(); release?.(); channel.close() }
  }, [])

  if (state === 'active') return <>{children}</>
  return (
    <div className="elsewhere" role="status">
      {state === 'waiting' ? <p>Ouverture…</p> : (
        <>
          <h1>Civil Notes est ouverte dans une autre fenêtre</h1>
          <p>Vos notes y sont enregistrées. Une seule fenêtre à la fois, pour que rien ne soit écrasé.</p>
          <button className="primary" onClick={() => location.reload()}>Utiliser ici</button>
        </>
      )}
    </div>
  )
}
