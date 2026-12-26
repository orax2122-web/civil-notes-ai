/** Enregistrement audio d'un cours, attaché à la page ; le son reste sur la tablette. */
import { useEffect, useRef, useState } from 'react'
import { addAsset } from './assets'
import { getAsset } from './db'
import { saveFile } from './files'
import { uid, type Recording } from './model'

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

export function useRecorder(onDone: (pageId: string, r: Recording) => void, onError: (message: string) => void) {
  const [state, setState] = useState<{ pageId: string; since: number } | null>(null)
  const [now, setNow] = useState(0)
  const recorder = useRef<MediaRecorder | null>(null)
  const starting = useRef(false)
  const saved = useRef<Promise<void>>(Promise.resolve())

  useEffect(() => {
    if (!state) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    // Fermer l'application perdrait l'enregistrement en cours.
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    addEventListener('beforeunload', warn)
    return () => { clearInterval(timer); removeEventListener('beforeunload', warn) }
  }, [state])

  async function start(pageId: string) {
    if (starting.current || recorder.current) return
    starting.current = true
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const media = new MediaRecorder(stream, { audioBitsPerSecond: 32000 })
      const chunks: Blob[] = [], since = Date.now()
      media.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
      let finished = () => {}
      saved.current = new Promise((done) => { finished = done })
      media.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop())
        recorder.current = null
        setState(null)
        try {
          const type = media.mimeType || 'audio/webm'
          const name = `Cours du ${new Date(since).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}`
          const asset = await addAsset(`${name}.${type.includes('mp4') ? 'm4a' : 'webm'}`, type, await new Blob(chunks, { type }).arrayBuffer())
          onDone(pageId, { id: uid(), asset: asset.id, name, seconds: Math.round((Date.now() - since) / 1000), at: since })
        } catch { onError('L’enregistrement n’a pas pu être sauvegardé.') }
        finished()
      }
      media.start(1000)
      recorder.current = media
      setState({ pageId, since })
    } catch {
      onError('Micro inaccessible : autorisez le micro pour cette application.')
    } finally { starting.current = false }
  }

  return { state, elapsed: state ? Math.max(0, (now - state.since) / 1000) : 0, start, stop: () => recorder.current?.stop(),
    /** Arrête l'enregistrement en cours et attend qu'il soit sauvegardé. */
    finish: async () => { if (recorder.current?.state === 'recording') recorder.current.stop(); await saved.current } }
}

export function RecordingItem({ recording, onRemove }: { recording: Recording; onRemove(): void }) {
  const [url, setUrl] = useState('')
  const [asked, setAsked] = useState(false)
  useEffect(() => {
    let made = '', gone = false
    getAsset(recording.asset).then((a) => { if (a && !gone) setUrl((made = URL.createObjectURL(new Blob([a.data], { type: a.type })))) })
    return () => { gone = true; if (made) URL.revokeObjectURL(made) }
  }, [recording.asset])
  async function keep() {
    const a = await getAsset(recording.asset)
    if (a) await saveFile(a.name.replace(/[/:]/g, '-'), new Blob([a.data], { type: a.type }))
  }
  return (
    <div className="recording" data-testid="recording">
      <b>{recording.name}</b> <small>{clock(recording.seconds)}</small>
      {url && <audio controls src={url} />}
      <div className="sci-row">
        <button type="button" onClick={keep}>Enregistrer le fichier</button>
        <button type="button" onClick={() => (asked ? onRemove() : setAsked(true))}>{asked ? 'Confirmer la suppression' : 'Supprimer'}</button>
      </div>
    </div>
  )
}
