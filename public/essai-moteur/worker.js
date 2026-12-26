// Le calcul tourne à part : l'écran reste fluide pendant ce temps.
import { loadPyodide } from '../pyodide/pyodide.mjs'

const tests = [
  ['Système à 5 inconnues (exact)', `
from sympy import symbols, linsolve, Eq
x,y,z,t,u = symbols('x y z t u')
eqs = [Eq(x+y+z+t+u,15), Eq(2*x-y+z,3), Eq(x+3*y-t,3), Eq(z+t+2*u,17), Eq(3*x-u,-2)]
str(linsolve(eqs, [x,y,z,t,u]))`],
  ['Intégrale exacte', `
from sympy import integrate, exp, oo, Symbol, sqrt, pi
x = Symbol('x')
str(integrate(exp(-x**2), (x, -oo, oo)))`],
  ['Valeurs propres (NumPy)', `
import numpy as np
str(np.round(np.linalg.eigvalsh(np.array([[4,1,0],[1,3,1],[0,1,2]])), 4))`],
  ['Système non linéaire (SciPy)', `
from scipy.optimize import fsolve
import numpy as np
s = fsolve(lambda v: [v[0]**2+v[1]**2-25, v[0]-v[1]-1], [1,1])
str(np.round(s, 6))`],
]

const seconds = (since) => ((performance.now() - since) / 1000).toFixed(1).replace('.', ',') + ' s'
onmessage = async () => {
  try {
    let t = performance.now()
    postMessage({ step: 'Téléchargement et démarrage du moteur…' })
    const py = await loadPyodide({ indexURL: new URL('../pyodide/', self.location.href).href })
    await py.loadPackage(['sympy', 'numpy', 'scipy'], { messageCallback: () => {}, errorCallback: (m) => postMessage({ step: m }) })
    postMessage({ name: 'Démarrage du moteur', value: 'prêt', time: seconds(t) })
    for (const [name, code] of tests) {
      t = performance.now()
      postMessage({ step: `${name}…` })
      postMessage({ name, value: await py.runPythonAsync(code), time: seconds(t) })
    }
    postMessage({ done: true })
  } catch (e) { postMessage({ error: String(e.message || e) }) }
}
