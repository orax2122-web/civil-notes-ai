// Moteur Python (SymPy, NumPy, SciPy) : chargé à la demande, dans un fil séparé.
import { loadPyodide } from '../pyodide/pyodide.mjs'

let ready
const start = () => (ready ??= (async () => {
  const py = await loadPyodide({ indexURL: new URL('../pyodide/', self.location.href).href })
  await py.loadPackage(['sympy', 'numpy'], { messageCallback: () => {} })
  const source = await (await fetch(new URL('nonlinear.py', self.location.href))).text()
  await py.runPythonAsync(source)
  return py
})().catch((e) => { ready = undefined; throw e }))

onmessage = async ({ data: { id, payload } }) => {
  try {
    const py = await start()
    py.globals.set('payload', JSON.stringify(payload))
    postMessage({ id, result: JSON.parse(await py.runPythonAsync('solve_json(payload)')) })
  } catch (e) {
    // Python renvoie une trace : seule la dernière ligne est utile à l'écran.
    postMessage({ id, error: String(e.message || e).trim().split('\n').pop().replace(/^\w+(Error|Exception): /, '') })
  }
}
