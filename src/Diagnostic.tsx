import { useEffect, useState } from 'react'

const TYPES = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'contextmenu', 'auxclick', 'keydown']

/** Liste chaque combinaison distincte reçue du navigateur depuis l'ouverture : rien ne défile hors de vue. */
export function Diagnostic({ onClose }: { onClose(): void }) {
  const [seen, setSeen] = useState<string[]>([])
  useEffect(() => {
    const log = (e: any) => {
      if (e.target.closest?.('.diag')) return
      const line = e.type === 'keydown' ? `keydown ${e.key}`
        : `${e.type.replace('pointer', '')} ${e.pointerType ?? '?'} b=${e.button} bs=${e.buttons}`
      setSeen((s) => (s.includes(line) ? s : [...s, line].slice(-24)))
    }
    TYPES.forEach((t) => addEventListener(t, log, true))
    return () => TYPES.forEach((t) => removeEventListener(t, log, true))
  }, [])
  return (
    <div className="diag" data-testid="diag">
      <b>Diagnostic S Pen</b>
      <div>1. Bouton enfoncé, survolez. 2. Bouton enfoncé, tracez un trait. Puis capture d’écran.</div>
      <div className="codes">{seen.map((l) => <code key={l}>{l}</code>)}</div>
      <button onClick={() => setSeen([])}>Effacer</button> <button onClick={onClose}>Fermer</button>
    </div>
  )
}
