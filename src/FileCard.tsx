/** Fiche du fichier d'origine gardé dans un cahier : l'écouter, le regarder, le reprendre ou l'ouvrir ailleurs. */
import { useEffect, useState } from 'react'
import { fileSize, media } from './anyfile'
import { getAsset } from './db'
import { saveFile } from './files'

interface Props { file: { asset: string; name: string; size: number }; onNotice(text: string): void }

export function FileCard({ file, onNotice }: Props) {
  const kind = media(file.name)
  const [url, setUrl] = useState('')
  const [open, setOpen] = useState(true)
  useEffect(() => {
    let made = '', gone = false
    setUrl(''); setOpen(true)
    if (kind) getAsset(file.asset).then((a) => { if (a && !gone) setUrl((made = URL.createObjectURL(new Blob([a.data], { type: a.type })))) })
    return () => { gone = true; if (made) URL.revokeObjectURL(made) }
  }, [file.asset])

  const data = async () => (await getAsset(file.asset))!
  const shareable = typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([], file.name)] })
  async function share() {
    try {
      const a = await data()
      await navigator.share({ files: [new File([a.data], file.name, { type: a.type })] })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') onNotice('La tablette refuse de partager ce type de fichier : utilisez « Télécharger ».')
    }
  }
  if (!open) return <button className="file-chip" onClick={() => setOpen(true)}>📎 {file.name}</button>
  return (
    <div className="file-card" role="group" aria-label={`Fichier ${file.name}`}>
      <b>📎 {file.name}</b>
      <small>{fileSize(file.size)}{kind ? '' : ' · fichier gardé tel quel'}</small>
      {kind === 'audio' && url && <audio controls src={url} />}
      {kind === 'video' && url && <video controls playsInline src={url} />}
      <div>
        {shareable && <button onClick={share}>Ouvrir avec une autre application</button>}
        <button onClick={async () => onNotice(await saveFile(file.name, new Blob([(await data()).data])))}>Télécharger</button>
        <button aria-label="Masquer la fiche du fichier" onClick={() => setOpen(false)}>✕</button>
      </div>
    </div>
  )
}
