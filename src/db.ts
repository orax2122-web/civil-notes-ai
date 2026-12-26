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

/** Historique de la calculatrice scientifique. */
export async function putHistory<T extends { id: string }>(entry: T): Promise<void> {
  const db = ready ?? (await open())
  await new Promise<void>((resolve, reject) => {
    const t = db.transaction('history', 'readwrite')
    t.objectStore('history').put(entry)
    t.oncomplete = () => resolve()
    t.onerror = t.onabort = () => reject(t.error)
  })
}

export async function deleteHistory(id: string): Promise<void> {
  const db = ready ?? (await open())
  await new Promise<void>((resolve, reject) => {
    const t = db.transaction('history', 'readwrite')
    t.objectStore('history').delete(id)
    t.oncomplete = () => resolve()
    t.onerror = t.onabort = () => reject(t.error)
  })
}

export async function allHistory<T>(): Promise<T[]> {
  const db = ready ?? (await open())
  return new Promise((resolve, reject) => {
    const r = db.transaction('history').objectStore('history').getAll()
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}

function open() {
  return (dbp ??= new Promise<IDBDatabase>((resolve, reject) => {
    // Les versions 2 (« assets ») et 3 (« history ») ajoutent sans toucher aux données existantes.
    const r = indexedDB.open('civil-notes-ai', 3)
    r.onupgradeneeded = () => [...STORES, 'assets', 'history'].forEach((s) => {
      if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: 'id' })
    })
    r.onblocked = () => alertBlocked()
    r.onsuccess = () => {
      r.result.onversionchange = () => { r.result.close(); ready = undefined; dbp = undefined }
      resolve((ready = r.result))
    }
    r.onerror = () => reject(r.error)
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
