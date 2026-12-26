// Moteur Python (SymPy, NumPy) : chargé à la demande, dans un fil séparé.
import { loadPyodide } from '../pyodide/pyodide.mjs'

const CALLS = { nonlinear: 'solve_json', equation: 'equation_json', matrix: 'matrix_json', analysis: 'analysis_json', algebra: 'algebra_json' }
const NEEDS = { analysis: ['equation'], algebra: ['analysis'] }
let ready
const loaded = new Set()
const start = () => (ready ??= (async () => {
  const py = await loadPyodide({ indexURL: new URL('../pyodide/', self.location.href).href })
  await py.loadPackage(['sympy', 'numpy'], { messageCallback: () => {} })
  return py
})().catch((e) => { ready = undefined; throw e }))

/** Chaque fichier Python vit dans son propre espace de noms. */
async function moduleFor(py, type) {
  for (const other of NEEDS[type] ?? []) await moduleFor(py, other)
  if (!loaded.has(type)) {
    const response = await fetch(new URL(`${type}.py`, self.location.href))
    if (!response.ok) throw new Error('Fichier du moteur introuvable : une connexion est nécessaire au premier usage.')
    py.FS.writeFile(`/home/pyodide/cn_${type}.py`, await response.text())
    loaded.add(type)
  }
  return py.pyimport(`cn_${type}`)
}

onmessage = async ({ data: { id, type, payload } }) => {
  try {
    const py = await start()
    const module = await moduleFor(py, type)
    postMessage({ id, result: JSON.parse(module[CALLS[type]](JSON.stringify(payload))) })
  } catch (e) {
    // Python renvoie une trace : seule la dernière ligne est utile à l'écran.
    postMessage({ id, error: String(e.message || e).trim().split('\n').pop().replace(/^[\w.]*(Error|Exception): /, '') })
  }
}
