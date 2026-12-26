/** Pont vers le moteur Python. Il n'existe que dans l'application en ligne ou installée. */
export const engineAvailable = () => !(window as any).claude && /^https?:$/.test(location.protocol)

let worker: Worker | undefined, next = 0
const waiting = new Map<number, { ok(v: any): void; fail(e: Error): void }>()

function stop(message: string) {
  worker?.terminate()
  worker = undefined
  for (const w of waiting.values()) w.fail(new Error(message))
  waiting.clear()
}

export function ask<T>(type: 'nonlinear' | 'equation' | 'matrix' | 'analysis' | 'algebra', payload?: unknown): Promise<T> {
  if (!engineAvailable()) return Promise.reject(new Error('Le moteur de calcul avancé ne fonctionne que dans l’application en ligne ou installée.'))
  if (!worker) {
    worker = new Worker(new URL('moteur/worker.js', location.href), { type: 'module' })
    worker.onerror = () => stop('Le moteur n’a pas pu démarrer. Au premier usage, une connexion est nécessaire.')
    worker.onmessage = ({ data }) => {
      const w = waiting.get(data.id)
      waiting.delete(data.id)
      if (data.error) w?.fail(new Error(data.error))
      else w?.ok(data.result)
    }
  }
  const id = ++next
  return new Promise<T>((ok, fail) => {
    const timer = setTimeout(() => stop('Calcul trop long : il a été arrêté.'), 120_000)
    waiting.set(id, { ok: (v) => { clearTimeout(timer); ok(v) }, fail: (e) => { clearTimeout(timer); fail(e) } })
    worker!.postMessage({ id, type, payload })
  })
}
