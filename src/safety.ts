/** Suivi des sauvegardes : les notes ne vivent que sur l'appareil. */
import type { Library } from './model'

const KEY = 'civil-notes-last-backup', DAY = 86_400_000

export const lastBackup = () => { try { return Number(localStorage.getItem(KEY)) || 0 } catch { return 0 } }
export const markBackup = (t = Date.now()) => { try { localStorage.setItem(KEY, String(t)) } catch { /* stockage refusé */ } }

export function needsBackup(lib: Library, last: number, now = Date.now()) {
  const changed = lib.pages.some((p) => p.updatedAt > last)
  if (!changed) return false
  if (last) return now - last > 7 * DAY
  // Jamais sauvegardé : on attend qu'il y ait quelque chose à perdre.
  return lib.pages.length > 1 || lib.pages.some((p) => p.elements.length > 15 || p.pdf || p.bg || p.sheet)
}

export const backupAge = (last: number, now = Date.now()) => {
  if (!last) return 'jamais'
  const days = Math.floor((now - last) / DAY)
  return days < 1 ? 'aujourd’hui' : days === 1 ? 'hier' : `il y a ${days} jours`
}

/** Partage vers Drive, courriel… Chrome refuse le .json : le fichier est envoyé en .txt. */
export const shareFile = (name: string, blob: Blob) => new File([blob], `${name}.json.txt`, { type: 'text/plain' })
export const canShare = () => {
  if ((window as any).claude) return false // la page claude.ai ne le permet pas
  try { return !!navigator.canShare?.({ files: [new File(['x'], 'x.txt', { type: 'text/plain' })] }) } catch { return false }
}
