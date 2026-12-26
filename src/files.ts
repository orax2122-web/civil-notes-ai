/** Enregistre un fichier : via la page claude.ai si elle l'héberge, sinon par le navigateur. */
export async function saveFile(filename: string, data: Blob): Promise<string> {
  const host = (window as any).claude
  if (host?.use) {
    const downloads = await host.use('downloads')
    if (!downloads) return 'Le téléchargement est indisponible dans cette vue.'
    try { await downloads.save({ filename, data }) } catch { return 'Export annulé ou refusé.' }
    return `Fichier enregistré : ${filename}`
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(data)
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
  return `Téléchargement lancé : ${filename} (dossier « Téléchargements »)`
}
