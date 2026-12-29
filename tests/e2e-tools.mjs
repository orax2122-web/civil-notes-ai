// Outils de structures, rappel de sauvegarde, installation et usage hors connexion.
import assert from 'node:assert/strict'
import { reach } from './ribbon.mjs'
import { createRequire } from 'node:module'
import { readFileSync, existsSync } from 'node:fs'
import { createServer } from 'node:http'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH ?? 'playwright')
const out = process.env.SHOTS
const types = { html: 'text/html; charset=utf-8', js: 'text/javascript', png: 'image/png', svg: 'image/svg+xml', webmanifest: 'application/manifest+json' }
const server = createServer((q, r) => {
  const name = q.url.split('?')[0].slice(1) || 'index.html', file = new URL('../dist/' + name, import.meta.url)
  if (name.includes('..') || !existsSync(file)) return r.writeHead(404).end()
  r.setHeader('content-type', types[name.split('.').pop()]).end(readFileSync(file))
}).listen(0)
const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true })
const page = await context.newPage()
await page.addInitScript(() => { delete window.showSaveFilePicker; if (localStorage.getItem('cn:home') === null) localStorage.setItem('cn:home', 'false') })
const errors = []; page.on('pageerror', (e) => errors.push(e.message))
await page.goto(`http://localhost:${server.address().port}/`)
await page.getByText('✓ Enregistré').waitFor()

const dialog = page.getByRole('dialog')
const click = (name) => dialog.getByRole('button', { name, exact: true }).click()
const tool = async (name) => {
  await page.getByRole('button', { name: 'Outils', exact: true }).click()
  await page.locator('.ribbon').getByRole('button', { name }).click()
}
const fill = (label, v) => dialog.getByLabel(label, { exact: true }).fill(v)
const report = () => page.getByTestId('report').innerText()

await tool(/Sections/)
await dialog.getByLabel('Forme').selectOption('I')
await fill('Largeur b', '100'); await fill('Hauteur h', '200'); await fill('Âme tw', '6'); await fill('Semelle tf', '9')
await click('Calculer')
assert.match(await report(), /Ix = 1.?944 cm⁴/)
if (out) await page.screenshot({ path: `${out}/t-section.png` })
await click('Insérer dans la page')

await tool(/Hyperstatique/)
await fill('Longueur totale', '8'); await fill('Appuis', '0 a\n4 a\n8 a'); await fill('Charges', 'q 10 0 8')
await fill('Module E', '210')
await dialog.getByRole('button', { name: /dernière section/ }).click()
await click('Calculer')
assert.match(await report(), /x = 4 m : R = 50 kN/)
if (out) await page.screenshot({ path: `${out}/t-continue.png` })
await click('Nouvelle page')

await tool(/Treillis/)
await fill('Nœuds', '0 0\n4 0\n2 2'); await fill('Barres', '1 2\n2 3\n1 3'); await fill('Appuis', '1 a\n2 rh'); await fill('Charges', '3 0 10')
await click('Calculer')
assert.match(await report(), /barre 1-2 : N = 5 kN \(traction\)/)
await dialog.getByAltText('Aperçu').scrollIntoViewIfNeeded()
if (out) await page.screenshot({ path: `${out}/t-treillis.png` })
await click('Nouvelle page')

// Capture d'une zone avec le stylet : aperçu, enregistrement, collage.
await page.getByRole('button', { name: 'Insertion', exact: true }).click()
await page.getByRole('button', { name: 'Capture de zone' }).click()
const box = await page.getByTestId('canvas').boundingBox()
const drag = async () => {
  await page.mouse.move(box.x + box.width / 2 - 150, box.y + 80); await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 150, box.y + 250, { steps: 8 }); await page.mouse.up()
}
await drag()
await dialog.getByAltText('Capture').waitFor()
if (out) await page.screenshot({ path: `${out}/t-capture.png` })
const [png] = await Promise.all([page.waitForEvent('download'), click('Enregistrer l’image')])
assert.match(png.suggestedFilename(), /^capture-.*\.png$/)
const size = readFileSync(await png.path())
assert.ok(size.readUInt32BE(16) > 100 && size.readUInt32BE(20) > 100, 'dimensions de la capture')
await drag()
await click('Coller sur une nouvelle page')
await page.waitForTimeout(500)
assert.equal(await page.getByRole('dialog').count(), 0)

// Fenêtre de recherche : résultats avec le mot en évidence, sans tenir compte des accents.
await page.getByRole('button', { name: 'Chercher un mot-clé' }).click()
const finder = page.getByRole('dialog', { name: 'Recherche' })
await finder.getByLabel('Mot-clé').fill('TRACTION')
await finder.getByText('1 page(s) trouvée(s)').waitFor()
assert.equal(await finder.locator('mark').innerText(), 'traction')
if (out) await page.screenshot({ path: `${out}/t-search.png` })
await finder.locator('.result').click()
assert.match(await page.getByTestId('pageno').innerText(), /Page 3 /)
await finder.getByRole('button', { name: 'Fermer la recherche' }).click()

// Épaisseur du trait et diamètre de la gomme.
await page.getByRole('button', { name: 'Accueil', exact: true }).click()
const all = () => page.evaluate(() => new Promise((res) => { indexedDB.open('civil-notes-ai').onsuccess = (e) => {
  e.target.result.transaction('pages').objectStore('pages').getAll().onsuccess = (x) => res(x.target.result.flatMap((p) => p.elements)) } }))
await page.getByRole('button', { name: '+ Page' }).click()
// Appui long sur l'outil : sa fenêtre de réglage s'ouvre.
const longPress = async (name) => {
  await page.getByRole('button', { name, exact: true }).hover(); await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up()
  await page.getByRole('dialog', { name: 'Réglage de la taille' }).waitFor()
}
const dismiss = async () => { await page.mouse.click(900, 600); assert.equal(await page.getByRole('slider').count(), 0, 'fenêtre fermée') }
assert.equal(await page.getByRole('slider').count(), 0, 'plus de réglette dans le ruban')
await longPress('Stylo')
await page.getByRole('slider', { name: 'Épaisseur du trait' }).fill('12')
await dismiss()
await longPress('Gomme')
await page.getByRole('button', { name: 'Diamètre de la gomme : augmenter' }).click()
assert.equal(await page.getByRole('slider', { name: 'Diamètre de la gomme' }).inputValue(), '20')
await dismiss()
await page.getByRole('button', { name: 'Stylo', exact: true }).click()
const area = await page.getByTestId('canvas').boundingBox()
const line = async (dy) => { await page.mouse.move(area.x + 200, area.y + dy); await page.mouse.down(); await page.mouse.move(area.x + 400, area.y + dy, { steps: 10 }); await page.mouse.up(); await page.getByText('✓ Enregistré').waitFor() }
const before = (await all()).length
await line(100)
assert.equal((await all()).find((e) => e.size === 12)?.type, 'stroke', 'trait épais')
// Gomme à 40 px du trait : une petite gomme ne l'atteint pas, une grande oui.
await page.getByRole('button', { name: 'Gomme', exact: true }).click()
const rub = async () => { await page.mouse.move(area.x + 300, area.y + 140); await page.mouse.down(); await page.mouse.move(area.x + 305, area.y + 140); await page.mouse.up(); await page.waitForTimeout(300) }
await rub()
assert.equal((await all()).length, before + 1, 'petite gomme : trait intact')
await longPress('Gomme')
await page.getByRole('slider', { name: 'Diamètre de la gomme' }).fill('100')
if (out) await page.screenshot({ path: `${out}/t-sliders.png` })
await dismiss()
await rub()
assert.equal((await all()).length, before + 2, 'grande gomme : le trait est coupé')

// Choix de l'emplacement : la fenêtre du système reçoit le nom proposé et le fichier y est écrit.
await page.evaluate(() => {
  window.picked = null
  window.showSaveFilePicker = async ({ suggestedName }) => ({ name: suggestedName, createWritable: async () => ({ write: async (b) => { window.picked = { name: suggestedName, head: await b.slice(0, 4).text() } }, close: async () => {} }) })
})
await page.getByRole('button', { name: 'Enregistrer un fichier' }).click()
assert.match(await dialog.innerText(), /demande le dossier/)
await click('Enregistrer')
await page.waitForFunction(() => window.picked)
assert.deepEqual(await page.evaluate(() => window.picked), { name: 'Mon premier cahier.pdf', head: '%PDF' })
await page.evaluate(() => { window.showSaveFilePicker = async () => { throw new DOMException('non', 'AbortError') } })
await page.getByRole('button', { name: 'Enregistrer un fichier' }).click()
await click('Enregistrer')
await page.getByText('Enregistrement annulé').waitFor()
await page.evaluate(() => { delete window.showSaveFilePicker })

// Écran « Mes notes » : récentes, toutes les notes, ouverture, nouvelle note.
await page.getByRole('button', { name: 'Mes notes', exact: true }).click()
const home = page.getByTestId('home')
assert.equal(await home.getByTestId('recent').locator('.note-card').count(), 1)
assert.equal(await page.getByRole('navigation', { name: 'Ruban' }).isVisible(), false, 'outils repliés sur Mes notes')
await home.getByRole('button', { name: '＋ Nouvelle note' }).click()
await page.getByLabel('Nom').fill('Résistance des matériaux'); await page.getByRole('button', { name: 'OK' }).click()
await home.waitFor({ state: 'detached' })
await page.getByRole('button', { name: 'Mes notes', exact: true }).click()
assert.match(await home.getByTestId('all-notes').locator('.note-card').first().innerText(), /Résistance des matériaux[\s\S]*Aujourd’hui/)
assert.equal(await home.getByTestId('all-notes').locator('.note-card').count(), 2)
await home.getByTestId('all-notes').locator('img').first().waitFor()
await page.waitForTimeout(500)
if (out) await page.screenshot({ path: `${out}/t-home.png` })
await home.getByLabel('Chercher dans mes notes').fill('resistance')
assert.equal(await home.getByTestId('all-notes').locator('.note-card').count(), 1)
await home.getByLabel('Chercher dans mes notes').fill('')
// Le menu complet reste disponible au-dessus de « Mes notes ».
for (const name of ['Fichier', 'Insertion', 'Outils', 'Affichage']) assert.ok(await page.getByRole('button', { name, exact: true }).isVisible(), name)
await page.getByRole('button', { name: 'Fichier', exact: true }).click()
await page.getByRole('menuitem', { name: /Enregistrer sous/ }).waitFor()
assert.ok(await home.isVisible())
if (out) await page.screenshot({ path: `${out}/t-home-menu.png` })
await page.getByRole('button', { name: 'Fichier', exact: true }).click()
await page.getByRole('button', { name: 'Outils', exact: true }).click()
assert.ok(await home.isVisible(), 'changer d’onglet garde Mes notes')
await page.locator('.ribbon').getByRole('button', { name: 'Poutre', exact: true }).click()
await home.waitFor({ state: 'detached' })
await dialog.getByRole('button', { name: 'Fermer' }).click()
await page.getByRole('button', { name: 'Accueil', exact: true }).click()
await page.getByRole('button', { name: 'Mes notes', exact: true }).click()
await home.getByRole('button', { name: /^.*Mon premier cahier/ }).first().click()
await home.waitFor({ state: 'detached' })

// Rappel de sauvegarde, puis disparition après une sauvegarde.
const reminder = page.locator('.reminder')
await reminder.waitFor()
const [download] = await Promise.all([page.waitForEvent('download'), reminder.getByRole('button', { name: 'Créer la copie' }).click()])
assert.match(download.suggestedFilename(), /^civil-notes-.*\.json$/)
await reminder.waitFor({ state: 'detached' })

// Hors connexion : l'application redémarre avec les notes, sur « Mes notes ».
await page.evaluate(() => localStorage.setItem('cn:home', 'true'))
await page.evaluate(() => navigator.serviceWorker.ready)
await page.getByText('✓ Enregistré').waitFor()
await context.setOffline(true)
await new Promise((r) => server.close(r))
await page.reload()
await page.getByText('✓ Enregistré').waitFor()
await page.getByTestId('home').getByRole('button', { name: 'Reprendre' }).click()
await page.getByTestId('canvas').waitFor()
assert.match(await page.getByTestId('pageno').innerText(), /Page \d \/ 5/)
assert.deepEqual(errors, [])
console.log('E2E outils et hors connexion : OK')
await browser.close()
server.closeAllConnections()
