/** Fichiers que l'application n'a pas de lecteur dédié pour : texte affiché, sinon gardé tel quel. */

const TEXT = ['txt', 'md', 'log', 'json', 'xml', 'html', 'htm', 'css', 'js', 'ts', 'py', 'c', 'h', 'cpp', 'java', 'tex', 'ini', 'yaml', 'yml', 'sql', 'm', 'r', 'sh', 'bat', 'geojson', 'srt']
export const extensionOf = (name: string) => (name.includes('.') ? name.split('.').pop()!.toLowerCase() : '')
/** Au-delà, un texte est gardé comme fichier : des milliers de pages ne serviraient à rien. */
export const MAX_TEXT = 500_000
export const isText = (f: { name: string; size: number }) => TEXT.includes(extensionOf(f.name)) && f.size <= MAX_TEXT

export const media = (name: string): 'audio' | 'video' | null =>
  ['mp3', 'm4a', 'wav', 'ogg', 'aac', 'flac', 'opus'].includes(extensionOf(name)) ? 'audio' : ['mp4', 'webm', 'mov', 'm4v', 'ogv', '3gp'].includes(extensionOf(name)) ? 'video' : null

export const fileSize = (bytes: number) => (bytes > 1e6 ? `${(bytes / 1e6).toFixed(1).replace('.', ',')} Mo` : `${Math.max(1, Math.round(bytes / 1e3))} ko`)

/** Découpe un texte en pages, en repliant les lignes trop longues de préférence entre deux mots. */
export function textPages(text: string, columns = 80, rows = 56): string[] {
  const lines: string[] = []
  for (let line of text.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n')) {
    while (line.length > columns) {
      const space = line.lastIndexOf(' ', columns), at = space > columns / 2 ? space : columns
      lines.push(line.slice(0, at)); line = line.slice(at === space ? at + 1 : at)
    }
    lines.push(line)
  }
  return Array.from({ length: Math.max(1, Math.ceil(lines.length / rows)) }, (_, i) => lines.slice(i * rows, (i + 1) * rows).join('\n'))
}
