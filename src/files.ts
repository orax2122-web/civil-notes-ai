/**
 * Enregistre un fichier. Dans l'application, la tablette demande le nom et le dossier ;
 * sinon (page claude.ai, navigateur sans cette fonction) le fichier est téléchargé.
 * `data` peut être une fonction : la fenêtre de choix doit s'ouvrir dès le toucher, avant de préparer le contenu.
 */
export const canChoosePlace = () => !(window as any).claude && typeof (window as any).showSaveFilePicker === 'function'

const MIME: Record<string, string> = {
  pdf: 'application/pdf', png: 'image/png', json: 'application/json', csv: 'text/csv',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
}

export async function saveFile(filename: string, data: Blob | (() => Promise<Blob>)): Promise<string> {
  const make = async () => (typeof data === 'function' ? data() : data)
  const host = (window as any).claude
  if (host?.use) {
    const downloads = await host.use('downloads')
    if (!downloads) return 'Le téléchargement est indisponible dans cette vue.'
    const blob = await make()
    try { await downloads.save({ filename, data: blob }) } catch { return 'Export annulé ou refusé.' }
    return `Fichier enregistré : ${filename}`
  }
  if (canChoosePlace()) {
    let handle: any
    try {
      const ext = filename.split('.').pop()!.toLowerCase()
      handle = await (window as any).showSaveFilePicker({ suggestedName: filename, ...(MIME[ext] ? { types: [{ accept: { [MIME[ext]]: ['.' + ext] } }] } : {}) })
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'Enregistrement annulé.'
      // Fenêtre refusée par le navigateur : on télécharge.
    }
    if (handle) {
      const blob = await make()
      const out = await handle.createWritable()
      await out.write(blob)
      await out.close()
      return `Fichier enregistré : ${handle.name}, à l’emplacement choisi.`
    }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(await make())
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
  return `Téléchargement lancé : ${filename} (dossier « Téléchargements »)`
}
