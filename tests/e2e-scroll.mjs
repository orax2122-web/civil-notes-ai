// Document PDF lu en continu : défilement d'une page à l'autre et écriture sur une page voisine.
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { PDFDocument, rgb } from 'pdf-lib'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH ?? 'playwright')
const html = readFileSync(new URL('../dist/index.html', import.meta.url))
const server = createServer((q, r) => (q.url === '/' ? r.setHeader('content-type', 'text/html; charset=utf-8').end(html) : r.writeHead(404).end())).listen(0)
const pdf = await PDFDocument.create()
for (let i = 0; i < 5; i++) pdf.addPage([595, 842]).drawRectangle({ x: 100, y: 300, width: 400, height: 300, color: rgb(i / 5, 0.3, 0.6) })
const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
await context.addInitScript(() => { delete window.showSaveFilePicker })
const page = await context.newPage()
const errors = []; page.on('pageerror', (e) => errors.push(e.message))
await page.goto(`http://localhost:${server.address().port}/`)
await page.getByTestId('canvas').waitFor()
await page.getByTestId('office-input').setInputFiles({ name: 'livre.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()) })
await page.getByRole('dialog', { name: 'Importer des documents' }).getByRole('button', { name: /^Importer \(/ }).click()
await page.getByText('5 page(s) importée(s)', { exact: false }).waitFor()
const number = () => page.getByTestId('pageno').textContent()
const elements = () => page.evaluate(() => new Promise((ok) => {
  const open = indexedDB.open('civil-notes-ai')
  open.onsuccess = () => { const q = open.result.transaction('pages').objectStore('pages').getAll(); q.onsuccess = () => ok(q.result.filter((p) => p.pdf).map((p) => [p.pdf.index + 1, p.elements.length]).sort()) }
}))
assert.equal(await number(), 'Page 1 / 5')

const box = await page.getByTestId('canvas').boundingBox()
const cdp = await context.newCDPSession(page)
const pen = (type, x, y, buttons) => cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, pointerType: 'pen', force: 0.6 })
async function line(y) {
  const x = box.x + box.width / 2 - 100
  await pen('mousePressed', x, y, 1)
  for (let i = 1; i <= 10; i++) await pen('mouseMoved', x + i * 20, y, 1)
  await pen('mouseReleased', x + 200, y, 0)
  await page.waitForTimeout(400)
}
const wheel = async (dy) => { await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.wheel(0, dy); await page.waitForTimeout(400) }
const scale = (box.width - 24) / (595 * 96 / 72), height = 842 * (96 / 72) * scale

// La page 2 apparaît sous la page 1 : on y écrit sans changer de page à la main.
await wheel(height - box.height + 200)
assert.equal(await number(), 'Page 1 / 5', 'la page au milieu de l’écran reste la 1')
await line(box.y + box.height - 60)
assert.equal(await number(), 'Page 2 / 5', 'écrire sur la page 2 la rend courante')
assert.deepEqual(await elements(), [[1, 0], [2, 1], [3, 0], [4, 0], [5, 0]])
// Défiler loin : le numéro suit ; puis borne à la fin du document.
await wheel(height * 2.5)
assert.equal(await number(), 'Page 4 / 5')
await wheel(1e6)
assert.equal(await number(), 'Page 5 / 5')
await line(box.y + 200)
assert.deepEqual(await elements(), [[1, 0], [2, 1], [3, 0], [4, 0], [5, 1]])
await wheel(-1e6)
assert.equal(await number(), 'Page 1 / 5')

// Avec l'outil Main, un glissement lancé continue sur son élan.
await page.getByRole('button', { name: 'Déplacer la page', exact: true }).click()
const x = box.x + box.width / 2, from = box.y + box.height - 130, distance = 6 * 60
for (let n = 0; n < 2; n++) {
  await page.mouse.move(x, from); await page.mouse.down()
  for (let i = 1; i <= 6; i++) { await page.mouse.move(x, from - i * 60); await page.waitForTimeout(16) }
  await page.mouse.up()
  await page.waitForTimeout(2500)
}
// Deux glissements seuls ne couvrent pas une page : c'est l'élan qui y mène.
assert.ok(2 * distance < height)
assert.notEqual(await number(), 'Page 1 / 5', 'l’élan fait avancer le document')
// Orientation d'une seule page : paysage, quart de tour, export PDF, retour en portrait.
await page.getByRole('button', { name: 'Déplacer la page', exact: true }).click().catch(() => {})
await page.getByRole('button', { name: 'Stylo', exact: true }).click()
await wheel(-1e6)
const first = () => page.evaluate(() => new Promise((ok) => {
  const open = indexedDB.open('civil-notes-ai')
  open.onsuccess = () => { const q = open.result.transaction('pages').objectStore('pages').getAll(); q.onsuccess = () => ok(q.result.filter((p) => p.pdf).sort((a, b) => a.pdf.index - b.pdf.index).map((p) => [Math.round(p.paper.width), Math.round(p.paper.height), p.frame?.turn ?? null])) }
}))
const orient = async (name) => {
  await page.getByRole('button', { name: 'Orientation…' }).click()
  await page.getByRole('button', { name, exact: false }).last().click()
  await page.waitForTimeout(600)
}
await orient('Paysage')
assert.deepEqual((await first()).slice(0, 2), [[297, 210, 90], [210, 297, null]], 'la page du document a tourné')
if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/paysage-pdf.png` })
await orient('Portrait')
assert.deepEqual((await first())[0], [210, 297, 0])
await orient('Tourner à gauche')
assert.deepEqual((await first())[0], [297, 210, 270])
await orient('Tourner à droite')
await orient('Paysage')
// L'export PDF garde la feuille en paysage pour la page 1, les autres inchangées.
await page.getByRole('button', { name: 'Enregistrer un fichier' }).click()
const save = page.getByRole('dialog')
await save.getByText('PDF de tout le cahier').click()
const [download] = await Promise.all([page.waitForEvent('download'), save.getByRole('button', { name: 'Enregistrer', exact: true }).click()])
const out = await PDFDocument.load(readFileSync(await download.path()))
assert.deepEqual(out.getPages().slice(0, 2).map((p) => [Math.round(p.getWidth()), Math.round(p.getHeight())]), [[842, 595], [595, 842]])
if (process.env.SHOTS) await download.saveAs(`${process.env.SHOTS}/oriente.pdf`)
await orient('Portrait')
assert.deepEqual((await first())[0].slice(0, 2), [210, 297])
if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/continu.png` })
// Affichage : aller à une page, largeur ou page entière, mode lecture.
await page.getByRole('button', { name: 'Affichage', exact: true }).click()
await page.getByRole('button', { name: 'Aller à la page…' }).click()
await page.getByRole('dialog').getByRole('spinbutton').fill('4')
await page.getByRole('dialog').getByRole('button', { name: 'OK' }).click()
assert.equal(await number(), 'Page 4 / 5')
await page.getByRole('button', { name: 'Page entière' }).click()
if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/entiere.png` })
await page.waitForTimeout(500)
if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/entiere.png` })
await page.getByRole('button', { name: 'Largeur', exact: true }).click()
await page.getByRole('button', { name: 'Mode lecture' }).click()
await page.waitForTimeout(600)
assert.equal(await page.locator('.app > header').isVisible(), false)
assert.equal(await page.getByTestId('pageno').isVisible(), false)
const inked = await elements()
const full = await page.getByTestId('canvas').boundingBox()
await page.mouse.move(full.width / 2, full.height - 150); await page.mouse.down(); await page.mouse.move(full.width / 2, full.height - 400, { steps: 6 }); await page.mouse.up()
await page.waitForTimeout(1500)
assert.deepEqual(await elements(), inked, 'en lecture, rien ne s’écrit')
if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/lecture.png` })
await page.getByRole('button', { name: 'Quitter la lecture' }).click()
assert.ok(await page.locator('.app > header').isVisible())
await page.getByRole('button', { name: 'Accueil', exact: true }).click()
assert.equal(await page.getByRole('button', { name: 'Stylo', exact: true }).getAttribute('aria-pressed'), 'true', 'le stylo revient')
// Lumière douce, pages à gauche, deux pages côte à côte (écriture sur la page de droite).
await page.getByRole('button', { name: 'Affichage', exact: true }).click()
const soft = page.getByRole('button', { name: 'Lumière douce' })
await soft.click()
assert.match(await page.getByTestId('canvas').evaluate((e) => getComputedStyle(e).filter), /sepia/)
await soft.click()
const left = page.getByRole('button', { name: 'Pages à gauche' })
await left.click(); assert.equal(await page.locator('.pages-panel').count(), 0)
await left.click(); assert.equal(await page.locator('.pages-panel').count(), 1)
await wheel(-1e6)
await page.getByRole('button', { name: 'Deux pages' }).click()
await page.getByRole('button', { name: 'Page entière' }).click()
await page.waitForTimeout(800)
if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/double.png` })
await page.getByRole('button', { name: 'Accueil', exact: true }).click()
await page.waitForTimeout(500)
const wide = await page.getByTestId('canvas').boundingBox()
const before = await elements()
const pen2 = async (x) => {
  await pen('mousePressed', x, wide.y + 120, 1)
  for (let i = 1; i <= 6; i++) await pen('mouseMoved', x + i * 8, wide.y + 120, 1)
  await pen('mouseReleased', x + 48, wide.y + 120, 0)
  await page.waitForTimeout(600)
}
await pen2(wide.x + wide.width / 2 + 40)
assert.equal(await number(), 'Page 2 / 5', 'on écrit sur la page de droite')
assert.equal((await elements())[1][1], before[1][1] + 1)
await pen2(wide.x + wide.width / 2 - 90)
assert.equal(await number(), 'Page 1 / 5', 'puis sur celle de gauche')
assert.equal((await elements())[0][1], before[0][1] + 1)
assert.deepEqual(errors, [])
console.log('E2E défilement : OK')
await browser.close()
server.close()
