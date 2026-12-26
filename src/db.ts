import type { Library } from './model'

const STORES = ['folders', 'notebooks', 'pages'] as const
export type Store = (typeof STORES)[number]
let dbp: Promise<IDBDatabase> | undefined
let ready: IDBDatabase | undefined

const alertBlocked = () => {
  const p = document.querySelector('.loading')
  if (p) p.textContent = 'Fermez les autres onglets Civil Notes AI pour terminer la mise à jour.'
}

/** Fichiers importés (PDF, photos), conservés tels quels. */
export interface Asset { id: string; name: string; type: string; data: ArrayBuffer }

export async function putAsset(a: Asset): Promise<void> {
  const db = ready ?? (await open())
  await new Promise<void>((resolve, reject) => {
    const t = db.transaction('assets', 'readwrite')
    t.objectStore('assets').put(a)
    t.oncomplete = () => resolve()
    t.onerror = t.onabort = () => reject(t.error)
  })
}

export async function getAsset(id: string): Promise<Asset | undefined> {
  const db = ready ?? (await open())
  return new Promise((resolve, reject) => {
    const r = db.transaction('assets').objectStore('assets').get(id)
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}

/**
 * Historique de la calculatrice scientifique, dans sa propre base : ajouter une fonction
 * ne doit jamais changer la base des notes (une autre fenêtre ouverte bloquerait le démarrage).
 */
let historyDb: Promise<IDBDatabase> | undefined
const openHistory = () => (historyDb ??= new Promise<IDBDatabase>((resolve, reject) => {
  const r = indexedDB.open('civil-notes-sci', 1)
  r.onupgradeneeded = () => { r.result.createObjectStore('history', { keyPath: 'id' }) }
  r.onsuccess = () => resolve(r.result)
  r.onerror = () => { historyDb = undefined; reject(r.error) }
}))

async function history<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await openHistory()
  return new Promise((resolve, reject) => {
    const t = db.transaction('history', mode), r = run(t.objectStore('history'))
    t.oncomplete = () => resolve(r.result as T)
    t.onerror = t.onabort = () => reject(t.error)
  })
}
export const putHistory = <T extends { id: string }>(entry: T) => history<void>('readwrite', (s) => s.put(entry))
export const deleteHistory = (id: string) => history<void>('readwrite', (s) => s.delete(id))
export const allHistory = <T,>() => history<T[]>('readonly', (s) => s.getAll())

const NEEDED = [...STORES, 'assets']

/** Ouvre la base des notes dans sa version actuelle ; ne la met à niveau que s'il manque une table. */
function open(version?: number): Promise<IDBDatabase> {
  if (version === undefined && dbp) return dbp
  return (dbp = new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open('civil-notes-ai', version)
    r.onupgradeneeded = () => NEEDED.forEach((s) => {
      if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: 'id' })
    })
    r.onblocked = () => alertBlocked()
    r.onsuccess = () => {
      const db = r.result
      if (NEEDED.some((s) => !db.objectStoreNames.contains(s))) { db.close(); resolve(open(db.version + 1)); return }
      db.onversionchange = () => { db.close(); ready = undefined; dbp = undefined }
      resolve((ready = db))
    }
    r.onerror = () => { dbp = undefined; reject(r.error) }
  }))
}

export async function load(): Promise<Library> {
  const db = await open()
  const all = (s: Store) => new Promise<any[]>((resolve, reject) => {
    const r = db.transaction(s).objectStore(s).getAll()
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
  const [folders, notebooks, pages] = await Promise.all(STORES.map(all))
  return { folders, notebooks, pages }
}

export interface Change { store: Store; id: string; value?: unknown }

/** Écrit un lot de changements dans une seule transaction (valeur absente = suppression). */
export async function write(changes: Change[]): Promise<void> {
  if (!changes.length) return
  // Base déjà ouverte : la transaction est créée sans délai, avant une éventuelle fermeture de la page.
  const db = ready ?? (await open())
  await new Promise<void>((resolve, reject) => {
    const t = db.transaction([...STORES], 'readwrite')
    for (const c of changes) {
      if (c.value === undefined) t.objectStore(c.store).delete(c.id)
      else t.objectStore(c.store).put(c.value)
    }
    t.commit?.()
    t.oncomplete = () => resolve()
    t.onerror = t.onabort = () => reject(t.error)
  })
}

export function diff(prev: Library, next: Library): Change[] {
  return STORES.flatMap((store) => {
    const before = new Map<string, unknown>(prev[store].map((x) => [x.id, x]))
    const out: Change[] = []
    for (const x of next[store]) {
      if (before.get(x.id) !== x) out.push({ store, id: x.id, value: x })
      before.delete(x.id)
    }
    for (const id of before.keys()) out.push({ store, id })
    return out
  })
}
