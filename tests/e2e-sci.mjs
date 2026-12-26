// Calculatrice scientifique : l'application construite, servie avec son moteur.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright')

const MIME = { html: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript', wasm: 'application/wasm', json: 'application/json' }
const root = new URL('../dist', import.meta.url).pathname
const server = createServer(async (q, r) => {
  let p = new URL(q.url, 'http://x').pathname; if (p.endsWith('/')) p += 'index.html'
  try { const data = await readFile(root + p); r.setHeader('content-type', MIME[p.split('.').pop()] || 'application/octet-stream'); r.end(data) }
  catch { r.statusCode = 404; r.end() }
}).listen(0)
const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
await page.addInitScript(() => { if (localStorage.getItem('cn:home') === null) localStorage.setItem('cn:home', 'false') })
await page.goto(`http://localhost:${server.address().port}/`)
await page.getByText('✓ Enregistré').waitFor()
const out = process.env.SHOTS
const click = (name) => page.getByRole('button', { name, exact: true }).click()
const open = async () => { await click('Outils'); await click('Calculatrice scientifique'); await page.getByTestId('sci').waitFor() }
const fill = async (lines) => { for (const [i, l] of lines.entries()) await page.getByLabel(`Équation ${i + 1}`).fill(l) }
const result = page.getByTestId('sci-result')

await open()
await page.getByLabel('Nombre d’inconnues').selectOption('5')
await fill(['x+y+z+t+u=15', '2x−y+z=3', 'x+3y−t=3', 'z+t+2u=17', '3x−u=−2'])
await click('Résoudre')
await result.waitFor()
assert.match(await result.innerText(), /Solution unique[\s\S]*x = 1[\s\S]*u = 5/)
assert.doesNotMatch(await result.innerText(), /Démonstration\n/)
await click('Démonstration complète')
assert.match(await result.innerText(), /Vérification[\s\S]*Équation 5 : .*✓/)
if (out) await page.screenshot({ path: `${out}/sci-linear.png` })
await page.getByLabel('Méthode').selectOption('cramer')
await click('Résoudre')
await result.getByText('Méthode : Cramer').waitFor()

// Insertion dans la page, puis retour au module.
await click('Insérer dans la page')
await page.getByTestId('sci').waitFor({ state: 'detached' })
await open()

// Non linéaire : moteur Python.
await page.getByLabel('Nombre d’inconnues').selectOption('2')
await fill(['x^2 + y^2 = 25', 'x − y = 1'])
await click('Résoudre')
await result.getByText(/2 solution\(s\) trouvée\(s\)/).waitFor({ timeout: 120000 })
assert.match(await result.innerText(), /x ≈ −3\s*;\s*y ≈ −4[\s\S]*x ≈ 4\s*;\s*y ≈ 3/)
assert.match(await result.innerText(), /Matrice jacobienne[\s\S]*Itérations vers la solution 2/)
if (out) await page.screenshot({ path: `${out}/sci-nonlinear.png` })
await fill(['x^2 + y^2 = −1', 'x = y'])
await click('Résoudre')
await result.getByText('Aucune solution trouvée').waitFor({ timeout: 60000 })

// Historique : conservé après rechargement, réutilisable, supprimable.
await page.reload(); await page.getByText('✓ Enregistré').waitFor(); await open()
await page.getByRole('tab', { name: /Historique \(4\)/ }).click()
await page.locator('.sci-history li', { hasText: 'x − y = 1' }).getByRole('button', { name: 'Reprendre' }).click()
assert.equal(await page.getByLabel('Équation 2').inputValue(), 'x − y = 1')
await page.getByRole('tab', { name: /Historique/ }).click()
await page.getByRole('button', { name: 'Supprimer ce calcul' }).first().click()
await page.getByRole('tab', { name: /Historique \(3\)/ }).waitFor()

// Outils existants accessibles depuis le module ; hors connexion.
await page.getByRole('tab', { name: 'Autres calculs' }).click()
await click('🏗 Poutre')
await page.getByRole('dialog').getByRole('button', { name: 'Fermer' }).click()

// La petite calculatrice est dans le module, et dans lui seul.
assert.equal(await page.locator('.ribbon').getByRole('button', { name: 'Calculatrice', exact: true }).count(), 0)
await click('🧮 Calculatrice')
await page.getByRole('dialog', { name: 'Calculatrice scientifique' }).waitFor()
await click('Fermer la calculatrice')
await open()

// Équations à une inconnue.
const equation = async (text, expected) => {
  await page.getByLabel('Équation à résoudre').fill(text)
  await click('Résoudre')
  await result.waitFor({ timeout: 120000 })
  assert.match(await result.innerText(), expected, text)
}
await page.getByRole('tab', { name: 'Équations', exact: true }).click()
await page.getByLabel('Équation à résoudre').fill('2x = 2'); await click('Résoudre'); await result.waitFor({ timeout: 120000 }); await click('Démonstration complète')
await equation('x^2 − 5x + 6 = 0', /2 solution\(s\) réelle\(s\)[\s\S]*x = 2[\s\S]*x = 3[\s\S]*Δ = b²/)
if (out) await page.screenshot({ path: `${out}/sci-equation.png`, fullPage: true })
await equation('3x + 5 = 11', /x = 2/)
await equation('x^2 + 4 = 0', /Aucune solution réelle/)
await page.getByLabel('Domaine des solutions').selectOption('complex')
await equation('x^2 + 4 = 0', /x = −2·i[\s\S]*x = 2·i/)
await page.getByLabel('Domaine des solutions').selectOption('real')
await equation('x^3 − 6x^2 + 11x − 6 = 0', /3 solution\(s\)[\s\S]*Factorisation/)
await equation('x^5 − x − 1 = 0', /x ≈ 1,167304/)
await equation('1/(x − 1) + 1 = x/(x − 1)', /Vraie pour toute valeur/)
await equation('(x^2 − 1)/(x − 1) = 0', /x = −1[\s\S]*Valeurs interdites/)
await equation('sqrt(x + 2) = x', /1 solution\(s\)[\s\S]*x = 2/)
await equation('exp(2x) = 5', /x = ln\(5\)\/2/)
await equation('ln(x) + ln(x − 3) = ln(10)', /x = 5/)
await equation('sin(x) = 1/2', /k entier[\s\S]*x = π\/6/)
await equation('cos(x) = x', /x ≈ 0,739085/)
await equation('x + y = 2', /x/).catch(() => {})
await page.getByRole('alert').getByText(/Plusieurs inconnues/).waitFor()

// Matrices.
await page.getByRole('tab', { name: 'Matrices', exact: true }).click()
const matrix = async (name, rows) => { for (const [i, r] of rows.entries()) for (const [j, v] of r.entries()) await page.getByLabel(`${name} ligne ${i + 1} colonne ${j + 1}`, { exact: true }).fill(v) }
const operation = async (op, expected) => {
  await page.getByLabel('Opération').selectOption(op)
  await click('Calculer')
  await result.waitFor({ timeout: 90000 })
  assert.match(await result.innerText(), expected, op)
}
await matrix('A', [['2', '1', '0'], ['1', '2', '1'], ['0', '1', '2']])
await operation('det', /det\(A\) = 4/)
await operation('rank', /rang\(A\) = 3/)
await operation('inverse', /A × A⁻¹ = I ✓/)
await operation('adjugate', /det\(A\) = 4 ✓/)
await operation('lu', /P × A = L × U ✓/)
await operation('eigen', /λ = 2 −[\s\S]*diagonalisable[\s\S]*✓/)
if (out) await page.screenshot({ path: `${out}/sci-matrix.png`, fullPage: true })
await operation('qr', /A = QR[\s\S]*Q·R = A[^\n]*✓/)
// Analyse : dérivées, intégrales, limites, séries.
const calc = async (op, values, expected) => {
  await page.getByLabel('Opération').selectOption(op)
  await click('Tout effacer')
  for (const [label, v] of Object.entries(values)) await page.getByLabel(label, { exact: true }).fill(v)
  await click('Calculer')
  const alert = page.getByRole('alert')
  await result.or(alert).first().waitFor({ timeout: 120000 })
  const text = (await result.count()) ? await result.innerText() : await alert.innerText()
  if (!expected.test(text)) console.log(`--- ${op} ${JSON.stringify(values)}\n${text.slice(0, 900)}`)
  assert.match(text, expected, op)
}
await page.getByRole('tab', { name: 'Dérivées', exact: true }).click()
await page.getByLabel('Fonction f').fill('x^2 * sin(x)'); await click('Calculer'); await result.waitFor({ timeout: 120000 }); await click('Démonstration complète')
assert.match(await result.innerText(), /df\/dx = x·\([\s\S]*Produit[\s\S]*concordent ✓/)
await calc('derive', { 'Fonction f': 'sin(x^2)', 'Ordre': '2' }, /Fonction composée|d\^2f\/dx\^2/)
await calc('derive', { 'Fonction f': '(x+1)/(x-1)' }, /Quotient|−2\/\(x − 1\)\^2/)
await calc('derive', { 'Fonction f': 'x^2 y^3', Variable: 'y' }, /∂f\/∂y = 3·x\^2·y\^2/)
await calc('gradient', { 'Fonction f': 'x^2 y + y^3' }, /∂f\/∂x = 2·x·y/)
await calc('implicit', { 'Relation entre x et y': 'x^2 + y^2 = 25' }, /dy\/dx = −x\/y/)
await calc('study', { 'Fonction f': 'x^3 - 3x' }, /maximum local en x = −1 : f = 2[\s\S]*minimum local en x = 1 : f = −2/)
await calc('study', { 'Fonction f': 'x^2 + y^2 - 2x' }, /minimum local en \(1 ; 0\) : f = −1/)
await page.getByRole('tab', { name: 'Intégrales', exact: true }).click()
await calc('definite', { 'Fonction f': 'x^2' }, /∫ = 9[\s\S]*Contrôle numérique ≈ 9 ✓/)
await calc('definite', { 'Fonction f': 'exp(-x^2)', De: '-∞', 'à (∞ accepté)': '∞' }, /√\(π\)/)
await calc('definite', { 'Fonction f': '1/x^2', De: '-1', 'à (∞ accepté)': '1' }, /diverge/)
await calc('definite', { 'Fonction f': '1/sqrt(x)', De: '0', 'à (∞ accepté)': '1' }, /∫ = 2/)
await calc('indefinite', { 'Fonction f': 'x * cos(x)' }, /x·sin\(x\) \+ cos\(x\) \+ C[\s\S]*par parties[\s\S]*✓/)
await calc('double', { 'Fonction f': 'x y' }, /Intégrale = 1\/8/)
await calc('triple', { 'Fonction f': '1' }, /Intégrale = 6/)
if (out) await page.screenshot({ path: `${out}/sci-integral.png`, fullPage: true })
await page.getByRole('tab', { name: 'Limites et séries', exact: true }).click()
await calc('limit', { 'Fonction f': 'sin(x)/x' }, /lim = 1/)
await calc('limit', { 'Fonction f': '1/x' }, /n’existe pas/)
await calc('limit', { 'Fonction f': '(1 + 1/x)^x', 'en (∞ accepté)': '∞' }, /lim = e/)
await calc('taylor', { 'Fonction f': 'exp(x)' }, /1 \+ x \+ x\^2\/2 \+ x\^3\/6 \+ x\^4\/24 \+ o\(x\^4\)/)
await calc('series', { 'Terme général': '1/n^2' }, /Σ = π\^2\/6/)
await calc('series', { 'Terme général': '1/n' }, /diverge/)
await calc('series', { 'Terme général': 'n', 'à (∞ accepté)': '100' }, /Σ = 5050/)

await page.getByRole('tab', { name: /Historique/ }).click()
await page.locator('.sci-history li', { hasText: 'Intégrale double' }).getByRole('button', { name: 'Reprendre' }).click()
assert.equal(await page.getByLabel('Opération').inputValue(), 'double')
await page.getByRole('tab', { name: /Historique/ }).click()
await page.locator('.sci-history li', { hasText: 'Déterminant' }).getByRole('button', { name: 'Reprendre' }).click()
assert.equal(await page.getByLabel('A ligne 1 colonne 1', { exact: true }).inputValue(), '2')
await context.setOffline(true)
await page.getByRole('tab', { name: 'Systèmes d’équations' }).click()
await fill(['x*y = 6', 'x + y = 5'])
await click('Résoudre')
await result.getByText(/2 solution\(s\) trouvée\(s\)/).waitFor({ timeout: 90000 })
// Une ancienne fenêtre figée garde la base des notes ouverte : l'application doit démarrer quand même.
await context.setOffline(false)
const holder = await context.newPage()
await holder.goto(`http://localhost:${server.address().port}/sw.js`)
await page.close()
await holder.evaluate(async () => {
  const done = (r) => new Promise((ok, fail) => { r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error) })
  await done(indexedDB.deleteDatabase('civil-notes-ai'))
  const r = indexedDB.open('civil-notes-ai', 2)
  r.onupgradeneeded = () => ['folders', 'notebooks', 'pages', 'assets'].forEach((s) => r.result.createObjectStore(s, { keyPath: 'id' }))
  window.kept = await done(r) // jamais fermée
})
const again = await context.newPage()
again.on('pageerror', (e) => errors.push(e.message))
await again.goto(`http://localhost:${server.address().port}/`)
await again.getByText('✓ Enregistré').waitFor({ timeout: 10000 })
await again.getByRole('button', { name: 'Outils', exact: true }).click()
await again.getByRole('button', { name: 'Calculatrice scientifique', exact: true }).click()
await again.getByLabel('Équation 1').fill('x + y = 3'); await again.getByLabel('Équation 2').fill('x − y = 1')
await again.getByRole('button', { name: 'Résoudre' }).click()
await again.getByRole('tab', { name: /Historique \([1-9]/ }).waitFor()
assert.deepEqual(errors, [])
console.log('E2E calculatrice scientifique : OK')
await browser.close(); server.close()
