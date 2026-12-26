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
await click('🔢 Matrices')
await page.getByRole('dialog').getByRole('button', { name: 'Fermer' }).click()
await context.setOffline(true)
await page.getByRole('tab', { name: 'Systèmes d’équations' }).click()
await fill(['x*y = 6', 'x + y = 5'])
await click('Résoudre')
await result.getByText(/2 solution\(s\) trouvée\(s\)/).waitFor({ timeout: 90000 })
assert.deepEqual(errors, [])
console.log('E2E calculatrice scientifique : OK')
await browser.close(); server.close()
