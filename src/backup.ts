import { allHistory, getAsset, putAsset, putHistory } from './db'
import { assetIds, type Library } from './model'

const toBase64 = (data: ArrayBuffer) => new Promise<string>((ok, fail) => {
  const r = new FileReader()
  r.onload = () => ok((r.result as string).split(',')[1] ?? '')
  r.onerror = () => fail(r.error)
  r.readAsDataURL(new Blob([data]))
})

/** Sauvegarde autonome : les notes et les fichiers (PDF, photos) qu'elles utilisent. */
export async function makeBackup(lib: Library): Promise<Blob> {
  const parts: string[] = []
  for (const id of assetIds(lib.pages)) {
    const a = await getAsset(id)
    if (a) parts.push(JSON.stringify({ id, name: a.name, type: a.type, data: await toBase64(a.data) }))
  }
  const head = JSON.stringify({ app: 'civil-notes-ai', version: 1, exportedAt: new Date().toISOString(), ...lib, history: await allHistory() })
  return new Blob([head.slice(0, -1), ',"assets":[', parts.join(','), ']}'], { type: 'application/json' })
}

export async function restoreAssets(text: string) {
  for (const h of JSON.parse(text).history ?? []) {
    if (h && typeof h.id === 'string' && Array.isArray(h.equations) && h.equations.every((e: unknown) => typeof e === 'string')) await putHistory(h)
  }
  for (const a of JSON.parse(text).assets ?? []) {
    if (!a?.id || typeof a.data !== 'string' || (await getAsset(a.id))) continue
    const data = Uint8Array.from(atob(a.data), (ch) => ch.charCodeAt(0)).buffer
    await putAsset({ id: a.id, name: String(a.name), type: String(a.type), data })
  }
}
