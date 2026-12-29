// Photos et PDF : npm run build && node tests/e2e-phase2.mjs
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import assert from 'node:assert/strict'
import { reach } from './ribbon.mjs'
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib'

const require = createRequire(import.meta.url)
let chromium
try { ({ chromium } = require('playwright')) } catch { ({ chromium } = require(process.env.PLAYWRIGHT_PATH)) }
const out = process.env.SHOTS || '.'

// PDF d'essai : une page droite et une page pivotée de 90°.
const src = await PDFDocument.create()
const font = await src.embedFont(StandardFonts.Helvetica)
for (const [i, rot] of [0, 90].entries()) {
  const p = src.addPage([595, 842])
  p.setRotation(degrees(rot))
  p.drawText(`Poutre isostatique page ${i + 1}`, { x: 60, y: rot ? 80 : 770, size: 26, font, rotate: degrees(rot) })
  p.drawRectangle({ x: 200, y: 300, width: 200, height: 100, borderWidth: 2, borderColor: rgb(0, 0, 0) })
}
const pdfFile = { name: 'Statique TD1.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await src.save()) }

const html = readFileSync(new URL('../dist/index.html', import.meta.url))
const server = createServer((req, res) => res.setHeader('content-type', 'text/html; charset=utf-8').end(req.url === '/vide' ? '<p>vide</p>' : html)).listen(0)
const base = `http://localhost:${server.address().port}`
const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true, acceptDownloads: true })
const page = await context.newPage()
await page.addInitScript(() => { delete window.showSaveFilePicker; if (localStorage.getItem('cn:home') === null) localStorage.setItem('cn:home', 'false') })
await page.addInitScript(() => { if (!sessionStorage.getItem('picker')) delete window.showSaveFilePicker })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => m.type() === 'error' && !m.text().includes('MIME type') && errors.push(m.text())) // sw.js absent du serveur d'essai

// Données laissées par la version 0.1 (base en version 1) : elles doivent survivre.
await page.goto(base + '/vide')
await page.evaluate(() => new Promise((done) => {
  const r = indexedDB.open('civil-notes-ai', 1)
  r.onupgradeneeded = () => ['folders', 'notebooks', 'pages'].forEach((s) => r.result.createObjectStore(s, { keyPath: 'id' }))
  r.onsuccess = () => {
    const t = r.result.transaction(['notebooks', 'pages'], 'readwrite')
    t.objectStore('notebooks').put({ id: 'n1', name: 'Ancien cahier', folderId: null, favorite: false, pageIds: ['p1'], updatedAt: 1 })
    t.objectStore('pages').put({ id: 'p1', notebookId: 'n1', title: 'Ancienne note', favorite: false, updatedAt: 1, paper: { template: 'grid', width: 210, height: 297, margin: 15, color: '#ffffff', lineColor: '#9db4d0' }, elements: [{ id: 'e1', type: 'stroke', tool: 'ball', color: '#000000', size: 3, pts: [[100, 100, 0.5], [200, 150, 0.5]] }] })
    t.oncomplete = () => { r.result.close(); done() }
  }
}))
await page.goto(base)
await page.getByText('✓ Enregistré').waitFor()
await page.getByText('Ancien cahier').first().waitFor()

const all = () => page.evaluate(() => new Promise((res) => {
  indexedDB.open('civil-notes-ai').onsuccess = (e) => {
    e.target.result.transaction('pages').objectStore('pages').getAll().onsuccess = (x) => res(x.target.result)
  }
}))
const saved = async () => { await page.getByText('✓ Enregistré').waitFor(); return all() }
const click = async (name) => { await reach(page, name); await page.getByRole('button', { name, exact: true }).click() }
const openTab = (name) => click(name)
const openPanel = async (button) => {
  const toggle = page.getByRole('button', { name: button, exact: true })
  if ((await toggle.getAttribute(button === 'Menu' ? 'aria-expanded' : 'aria-pressed')) !== 'true') await toggle.click()
}
const openFile = () => openPanel('Fichier'), openBooks = () => openPanel('Menu')
const item = (name) => page.getByRole('menuitem', { name }).click()
assert.equal((await saved()).find((p) => p.id === 'p1').elements.length, 1, 'ancienne note intacte')

await page.getByTestId('office-input').setInputFiles(pdfFile)
await page.getByRole('dialog', { name: 'Importer des documents' }).getByRole('button', { name: /^Importer \(/ }).click()
await page.getByText('2 page(s) importée(s)', { exact: false }).waitFor()
const cdp = await context.newCDPSession(page)
let box = await page.getByTestId('canvas').boundingBox()
const pen = (type, x, y, buttons) => cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, pointerType: 'pen', force: 0.6 })
async function stroke(a, b) {
  await pen('mousePressed', ...a, 1)
  for (let k = 1; k <= 20; k++) await pen('mouseMoved', a[0] + ((b[0] - a[0]) * k) / 20, a[1] + ((b[1] - a[1]) * k) / 20, 1)
  await pen('mouseReleased', ...b, 0)
}
// Coordonnées écran d'un point donné en fraction de la page.
const at = async (u, v) => {
  box = await page.getByTestId('canvas').boundingBox()
  const paper = (await all()).find((p) => p.pdf?.index === current).paper
  const w = (paper.width * 96) / 25.4, h = (paper.height * 96) / 25.4
  const s = Math.min((box.width - 24) / w, box.width > box.height ? 99 : (box.height - 24) / h, 2)
  return [box.x + (box.width - w * s) / 2 + u * w * s, box.y + 12 + v * h * s]
}
let current = 0
await page.waitForTimeout(800)
await click('Stylo'); await stroke(await at(0.1, 0.2), await at(0.4, 0.2))
await click('Surligneur'); await stroke(await at(0.1, 0.1), await at(0.6, 0.1))
await click('Commentaire'); await page.mouse.click(...(await at(0.8, 0.2)))
await page.getByLabel('Commentaire', { exact: true }).last().fill('Vérifier les réactions d’appui')
await click('OK')

// Gomme au double toucher
const touch = async (x, y) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}
await click('Stylo'); await page.waitForTimeout(700)
await touch(box.x + 600, box.y + 300); await page.waitForTimeout(80); await touch(box.x + 600, box.y + 300)
assert.equal(await page.getByRole('button', { name: 'Gomme', exact: true }).getAttribute('aria-pressed'), 'true', 'double toucher → gomme')
await page.waitForTimeout(500)
await touch(box.x + 600, box.y + 300); await page.waitForTimeout(80); await touch(box.x + 600, box.y + 300)
assert.equal(await page.getByRole('button', { name: 'Stylo', exact: true }).getAttribute('aria-pressed'), 'true', 'double toucher → stylo')
await page.screenshot({ path: `${out}/p2-pdf.png` })

await click('Page suivante'); current = 1
await page.waitForTimeout(800)
await stroke(await at(0.1, 0.8), await at(0.5, 0.8))
await page.screenshot({ path: `${out}/p2-pivot.png` })

await page.getByRole('button', { name: 'Menu', exact: true }).click()
await page.getByLabel('Rechercher').fill('isostatique page 2')
await page.locator('.result').first().waitFor()
await page.getByLabel('Rechercher').fill('')

async function saveAs(format, file) {
  await openFile(); await item(/Enregistrer sous/)
  await page.locator(`input[name=format][value="${format}"]`).check()
  const [d] = await Promise.all([page.waitForEvent('download'), click('Enregistrer')])
  await d.saveAs(`${out}/${file}`)
  return readFileSync(`${out}/${file}`)
}
// Volet des pages : ouvert avec le document, on touche une miniature pour y aller.
const panel = page.getByRole('navigation', { name: 'Pages du document' })
await click('Voir toutes les pages')
await panel.waitFor()
await click('Aller à la page 1'); await page.getByText('Page 1 / 2').waitFor()
await panel.locator('img').nth(1).waitFor()
if (out) await page.screenshot({ path: `${out}/pages.png` })
await click('Aller à la page 2'); await page.getByText('Page 2 / 2').waitFor()
await click('Fermer le volet des pages'); assert.equal(await panel.count(), 0)
await click('Voir toutes les pages'); await panel.waitFor()
await click('Voir toutes les pages'); assert.equal(await panel.count(), 0)
const exported = await PDFDocument.load(await saveAs('pdf', 'annote.pdf'))
assert.equal(exported.getPageCount(), 2)
assert.equal(exported.getPage(1).getRotation().angle, 90)

// Photo : insertion, rotation, recadrage, gomme sans effet sur elle.
await click('+ Page'); await page.getByText('Page 3 / 3').waitFor()
const png = await page.evaluate(() => {
  const c = document.createElement('canvas'); c.width = 800; c.height = 400
  const g = c.getContext('2d'); g.fillStyle = '#0a7'; g.fillRect(0, 0, 800, 400); g.fillStyle = '#fff'; g.font = '90px sans-serif'; g.fillText('TABLEAU', 40, 120)
  return c.toDataURL().split(',')[1]
})
await page.getByTestId('photo-input').setInputFiles({ name: 'tableau.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
await page.getByText('1 objet(s)').waitFor()
const image = async () => (await saved()).flatMap((p) => p.elements).find((e) => e.type === 'image')
const before = await image()
await click('Retoucher'); await click('↻ Tourner de 90°')
await page.getByLabel('Recadrer haut').fill('0.2')
await click('Appliquer')
const after = await image()
assert.equal(after.rotate, 90); assert.equal(after.crop.t, 0.2); assert.ok(after.h > after.w, 'photo pivotée')
assert.equal(after.asset, before.asset, 'original conservé')
box = await page.getByTestId('canvas').boundingBox()
await click('Gomme'); await stroke([box.x + box.width / 2 - 100, box.y + 150], [box.x + box.width / 2 + 100, box.y + 150])
assert.ok(await image(), 'la gomme ne supprime pas la photo')
await page.screenshot({ path: `${out}/p2-photo.png` })

// Sauvegarde complète puis restauration sur un appareil vierge.
await openFile(); await item(/Créer une copie de secours/)
const [d] = await page.waitForEvent('download').then((x) => [x])
await d.saveAs(`${out}/sauvegarde.json`)
const other = await (await browser.newContext()).newPage()
await other.addInitScript(() => localStorage.setItem('cn:home', 'false'))
await other.goto(base); await other.getByText('✓ Enregistré').waitFor()
await other.locator('input[accept^=".json"]').setInputFiles(`${out}/sauvegarde.json`)
await other.getByText('Sauvegarde importée', { exact: false }).waitFor()
const assets = await other.evaluate(() => new Promise((res) => {
  indexedDB.open('civil-notes-ai').onsuccess = (e) => { e.target.result.transaction('assets').objectStore('assets').count().onsuccess = (x) => res(x.target.result) }
}))
assert.equal(assets, 2, 'PDF et photo restaurés')

await page.reload(); await page.getByText('✓ Enregistré').waitFor()
assert.equal((await saved()).length, 4)
assert.deepEqual(errors, [])
console.log('E2E phase 2 : OK')
await browser.close(); server.close()
