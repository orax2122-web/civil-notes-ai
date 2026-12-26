/**
 * Prépare le moteur Python (SymPy, NumPy, SciPy) dans dist/pyodide.
 * Le cœur vient du paquet npm ; les bibliothèques, du dépôt officiel Pyodide, avec contrôle d'empreinte.
 */
import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'

const from = 'node_modules/pyodide', to = 'dist/pyodide', cache = 'node_modules/.cache/pyodide'
const lock = JSON.parse(await readFile(`${from}/pyodide-lock.json`, 'utf8'))
const { version } = JSON.parse(await readFile(`${from}/package.json`, 'utf8'))
await mkdir(to, { recursive: true }); await mkdir(cache, { recursive: true })
for (const f of ['pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json']) await copyFile(`${from}/${f}`, `${to}/${f}`)

const wanted = new Set()
const add = (name) => { if (!wanted.has(name)) { wanted.add(name); lock.packages[name].depends.forEach(add) } }
;['sympy', 'numpy', 'scipy'].forEach(add)
for (const name of wanted) {
  const { file_name: file, sha256 } = lock.packages[name]
  const ok = (data) => createHash('sha256').update(data).digest('hex') === sha256
  let data = await readFile(`${cache}/${file}`).catch(() => null)
  if (!data || !ok(data)) {
    const r = await fetch(`https://cdn.jsdelivr.net/pyodide/v${version}/full/${file}`)
    if (!r.ok) throw new Error(`Téléchargement impossible (${r.status}) : ${file}`)
    data = Buffer.from(await r.arrayBuffer())
    if (!ok(data)) throw new Error(`Empreinte incorrecte : ${file}`)
    await writeFile(`${cache}/${file}`, data)
  }
  await writeFile(`${to}/${file}`, data)
}
console.log(`Moteur prêt : ${[...wanted].join(', ')}`)
