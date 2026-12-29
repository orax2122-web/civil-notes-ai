// Deux fenêtres ne s'écrasent pas ; le dessin partiel donne la même image qu'un dessin complet.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
const { PDFDocument } = createRequire(import.meta.url)('pdf-lib')
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH ?? 'playwright')
const html = readFileSync(new URL('../dist/index.html', import.meta.url))
const server = createServer((_, r) => r.setHeader('content-type', 'text/html; charset=utf-8').end(html)).listen(0)
const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] })
const context = await browser.newContext({ viewport: { width: 1250, height: 730 }, permissions: ['microphone'] })
const errors = []
const open = async () => {
  const page = await context.newPage()
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => { localStorage.setItem('cn:home', 'false'); delete window.showSaveFilePicker })
  await page.goto(`http://localhost:${server.address().port}/`)
  await page.getByText('✓ Enregistré').waitFor()
  const cdp = await context.newCDPSession(page)
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const stroke = async (...points) => {
    await page.bringToFront()
    const box = await page.getByTestId('canvas').boundingBox()
    const pen = (type, [x, y], buttons) => cdp.send('Input.dispatchMouseEvent', { type, x: box.x + x, y: box.y + y, button: 'left', buttons, pointerType: 'pen', force: 0.6 })
    await pen('mousePressed', points[0], 1)
    for (let i = 1; i < points.length; i++) for (let k = 1; k <= 10; k++) await pen('mouseMoved', [points[i - 1][0] + ((points[i][0] - points[i - 1][0]) * k) / 10, points[i - 1][1] + ((points[i][1] - points[i - 1][1]) * k) / 10], 1)
    await pen('mouseReleased', points.at(-1), 0)
  }
  return { page, click, stroke }
}
const stored = async (page) => {
  await page.waitForTimeout(600)
  return page.evaluate(() => new Promise((res) => {
    indexedDB.open('civil-notes-ai').onsuccess = (e) => { e.target.result.transaction('pages').objectStore('pages').getAll().onsuccess = (x) => res(x.target.result[0]) }
  }))
}

// La seconde fenêtre prend la main ; la première termine son enregistrement et s'arrête d'écrire.
const first = await open()
await first.stroke([200, 200], [500, 200])
await first.click('Insertion'); await first.click('Enregistrer l’audio'); await first.page.waitForTimeout(1500)
const second = await open()
await first.page.getByText('ouverte dans une autre fenêtre').waitFor()
assert.equal((await stored(second.page)).audio?.length, 1, 'audio sauvegardé avant de céder la place')
await second.stroke([200, 300], [500, 300])
assert.equal((await stored(second.page)).elements.length, 2, 'les deux traits sont là')
// Retour à la première : elle relit tout.
await first.page.bringToFront(); await first.click('Utiliser ici'); await first.page.getByText('✓ Enregistré').waitFor()
await second.page.getByText('ouverte dans une autre fenêtre').waitFor()
await first.stroke([200, 400], [500, 400])
assert.equal((await stored(first.page)).elements.length, 3)
await second.page.close()

// Dessin partiel : après écriture, gomme, annulation et surlignage, l'image égale un dessin complet.
const { page, click, stroke } = first
await click('Accueil'); await click('Stylo')
for (let i = 0; i < 6; i++) await stroke([150 + i * 90, 120], [210 + i * 90, 380], [260 + i * 90, 160])
await click('Surligneur'); await stroke([160, 250], [700, 260])
await click('Gomme'); await stroke([150, 230], [720, 300])
await click('Annuler'); await click('Rétablir')
await stroke([400, 130], [420, 400])
await click('Stylo'); await stroke([300, 300], [600, 330])
await page.waitForTimeout(700)
const pixels = () => page.getByTestId('canvas').evaluate((e) => e.querySelector('canvas').toDataURL())
const partial = await pixels()
await page.reload(); await page.getByText('✓ Enregistré').waitFor(); await page.waitForTimeout(700)
const full = await pixels()
const differing = await page.evaluate(async ([a, b]) => {
  const read = async (url) => { const i = new Image(); i.src = url; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, c.width, c.height).data }
  const [x, y] = [await read(a), await read(b)]
  let n = 0
  for (let i = 0; i < x.length; i += 4) if (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > 60) n++
  return n
}, [partial, full])
assert.ok(differing < 50, `dessin partiel fidèle (${differing} pixels différents)`)

// Poignée des dossiers : tirer à droite élargit, pousser à gauche rabat, le choix est retenu.
await page.getByRole('button', { name: 'Mes notes', exact: true }).click()
const side = page.locator('.home-side'), grip = page.locator('.side-grip')
const pull = async (dx) => {
  const g = await grip.boundingBox(), x = g.x + g.width / 2, y = g.y + g.height / 2
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y, { steps: 8 }); await page.mouse.up()
}
const width = async () => (await side.boundingBox()).width
await pull(120); assert.ok(Math.abs((await width()) - 370) < 25, 'élargi')
await pull(-340); assert.equal(await side.count(), 0, 'rabattu')
await pull(300); assert.ok((await width()) > 250, 'tiré')
await grip.click(); assert.equal(await side.count(), 0, 'un toucher rabat')
await page.reload(); await page.getByText('✓ Enregistré').waitFor()
await page.getByRole('button', { name: 'Mes notes', exact: true }).click(); await grip.waitFor()
assert.equal(await side.count(), 0, 'choix retenu')
await grip.click(); assert.equal(await side.count(), 1)

// Même poignée avec un cahier ouvert, sur écran large puis étroit.
await page.getByRole('button', { name: 'Reprendre' }).click()
for (const size of [{ width: 1250, height: 730 }, { width: 780, height: 1200 }]) {
  await page.setViewportSize(size); await page.waitForTimeout(300)
  const aside = page.locator('.body > aside')
  if (await aside.count()) await grip.click()
  await pull(320); assert.equal(await aside.count(), 1, 'volet tiré')
  const before = (await aside.boundingBox()).width
  await pull(70); assert.ok((await aside.boundingBox()).width > before + 40, 'volet élargi')
  await pull(-600); assert.equal(await aside.count(), 0, 'volet rabattu')
}

// Assembler deux PDF et un cahier, dans l'ordre choisi, puis exporter le tout.
await page.setViewportSize({ width: 1250, height: 730 })
const makePdf = async (name, count, width) => {
  const d = await PDFDocument.create()
  for (let i = 0; i < count; i++) d.addPage([width, 800]).drawText(`${name} ${i + 1}`, { x: 40, y: 700 })
  return { name: `${name}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(await d.save()) }
}
await page.getByTestId('office-input').setInputFiles([await makePdf('A', 2, 500), await makePdf('B', 3, 600)])
await page.getByRole('dialog', { name: 'Importer des documents' }).getByRole('button', { name: 'Importer (2)' }).click()
await page.getByText('B : 3 page(s)').waitFor()
await click('Fichier'); await page.getByRole('menuitem', { name: /Combiner des cahiers/ }).click()
const dialog = page.getByRole('dialog', { name: 'Combiner des cahiers' })
const shelf = dialog.getByRole('group', { name: 'Cahiers disponibles' })
for (const n of ['A', 'B', 'Mon premier cahier']) await shelf.getByRole('button', { name: new RegExp(`${n}[\\s\\S]*page`) }).filter({ has: page.locator('b', { hasText: new RegExp(`^${n}$`) }) }).click()
await dialog.getByRole('button', { name: 'Avancer B' }).click()
// Les documents se voient, et on peut les feuilleter avant de les réunir.
await dialog.locator('.chosen img').nth(2).waitFor()
await dialog.getByRole('button', { name: 'Voir B' }).click()
await page.getByRole('button', { name: 'Page suivante de l’aperçu' }).click(); await page.getByAltText('Page 2').waitFor()
await page.getByRole('button', { name: 'Fermer l’aperçu' }).click()
await dialog.getByLabel('Nom du document').fill('Cours réunis')
await dialog.getByRole('button', { name: 'Combiner (6 pages)' }).click()
await page.getByText('Page 1 / 6').waitFor()
await page.getByRole('dialog').getByText('Enregistrer sous').waitFor()
const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('dialog').getByRole('button', { name: 'Enregistrer', exact: true }).click()])
const merged = await PDFDocument.load(readFileSync(await download.path()))
assert.deepEqual(merged.getPages().map((p) => Math.round(p.getWidth())).slice(0, 5), [600, 600, 600, 500, 500])
assert.equal(merged.getPageCount(), 6)

// Les dossiers s'ouvrent comme des fenêtres : sous-dossiers, retour, fermeture.
await click('Mes notes')
const tile = (name) => page.getByTestId('folders').getByRole('button', { name: new RegExp(`^(📁)?\\s*${name}`) })
await tile('2e année').click(); await tile('Hiver').click(); await tile('GCIV2210').click()
assert.equal(await page.getByTestId('folders').locator('.folder-tile:not(.folder-new)').count(), 3)
await page.getByRole('button', { name: 'Fenêtre précédente' }).click(); await tile('GCIV2210').waitFor()
await page.getByRole('button', { name: 'Dossier parent' }).click(); await tile('Automne').waitFor()
await page.getByRole('button', { name: 'Fermer la fenêtre' }).click(); await tile('1re année').waitFor()

// Importer depuis un dossier : aperçu, choix, puis le document arrive dans ce dossier.
await tile('1re année').click(); await tile('Automne').click(); await tile('MATH1073').click(); await tile('Devoirs').click()
const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: '📥 Importer dans ce dossier' }).click()])
await chooser.setFiles([await makePdf('Devoir', 2, 500)])
const incoming = page.getByRole('dialog', { name: 'Importer des documents' })
await incoming.locator('.merge-cover img').waitFor()
await incoming.getByRole('button', { name: 'Changer de dossier' }).click()
const picker = page.getByRole('dialog', { name: 'Choisir un dossier' })
await picker.getByRole('button', { name: 'Mes notes' }).click()
for (const n of ['2e année', 'Hiver', 'GCIV2210', 'Examens']) await picker.getByRole('button', { name: new RegExp(`^(📁)?\\s*${n}`) }).click()
await picker.getByRole('button', { name: 'Importer ici' }).click()
await incoming.getByRole('button', { name: 'Importer (1)' }).click()
await page.getByText('Page 1 / 2').waitFor()
assert.equal(await page.evaluate(() => new Promise((res) => { indexedDB.open('civil-notes-ai').onsuccess = (e) => { e.target.result.transaction('notebooks').objectStore('notebooks').getAll().onsuccess = (x) => res(x.target.result.find((n) => n.name === 'Devoir').folderId) } })), 'prog-2-2-01-3')

// Pause en fin de trait : la droite devient rectiligne avec chaque outil.
await click('Accueil')
const lastElement = () => page.evaluate(() => new Promise((res) => { indexedDB.open('civil-notes-ai').onsuccess = (e) => { const t = e.target.result.transaction(['notebooks', 'pages']); t.objectStore('notebooks').getAll().onsuccess = (n) => { const id = n.target.result.find((x) => x.name === 'Devoir').pageIds[0]; t.objectStore('pages').get(id).onsuccess = (p) => res(p.target.result.elements.at(-1)) } } }))
const cdp2 = await page.context().newCDPSession(page)
let y = 120
for (const [name, tool] of [['Stylo', 'ball'], ['Stylo plume', 'fountain'], ['Crayon', 'pencil'], ['Surligneur', 'highlighter']]) {
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).first().click()
  const box = await page.getByTestId('canvas').boundingBox()
  const pen = (type, x, dy, buttons) => cdp2.send('Input.dispatchMouseEvent', { type, x: box.x + x, y: box.y + y + dy, button: 'left', buttons, pointerType: 'pen', force: 0.6 })
  await pen('mousePressed', 200, 0, 1)
  for (let i = 1; i <= 30; i++) await pen('mouseMoved', 200 + i * 10, Math.sin(i / 3) * 6, 1)
  await page.waitForTimeout(900)
  await pen('mouseReleased', 500, Math.sin(10) * 6, 0)
  await page.waitForTimeout(500)
  const e = await lastElement()
  assert.deepEqual([e.type, e.tool, e.pts.length], ['stroke', tool, 2], `${name} rectiligne`)
  y += 70
}

// Boutons de la fenêtre, et création d'un dossier directement dans un dossier.
await click('Mes notes')
if (!(await tile('1re année').count())) await page.getByRole('button', { name: 'Fermer la fenêtre' }).click()
await tile('1re année').click()
await page.getByRole('button', { name: 'Agrandir la fenêtre' }).click()
assert.ok((await page.locator('.explorer').boundingBox()).y < 5, 'fenêtre agrandie')
await page.locator('.folder-new').click()
await page.getByRole('dialog').getByRole('textbox').fill('Stage'); await click('OK')
await tile('Stage').waitFor()
await page.getByRole('button', { name: 'Restaurer la fenêtre' }).click()
await page.getByRole('button', { name: 'Réduire la fenêtre' }).click()
assert.equal(await page.locator('.explorer').count(), 0)
await page.getByRole('button', { name: /Rouvrir la fenêtre/ }).click(); await tile('Stage').waitFor()
await page.getByRole('button', { name: 'Agrandir en plein écran' }).waitFor()

// Plusieurs fichiers choisis : on peut les combiner avant d'ouvrir.
const png = Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 20; c.height = 30; c.getContext('2d').fillRect(2, 2, 10, 10); return c.toDataURL('image/png').split(',')[1] }), 'base64')
await page.getByTestId('office-input').setInputFiles([await makePdf('Un', 2, 500), { name: 'schema.png', mimeType: 'image/png', buffer: png }, await makePdf('Deux', 1, 600)])
const several = page.getByRole('dialog', { name: 'Importer des documents' })
await several.getByRole('button', { name: /Combiner les fichiers/ }).click()
await several.getByRole('button', { name: 'Avancer Deux.pdf' }).click()
await several.getByLabel('Nom du document combiné').fill('Tout ensemble')
await several.getByRole('button', { name: 'Combiner et ouvrir (3)' }).click()
await page.getByText('Page 1 / 4').waitFor()

assert.deepEqual(errors, [])
console.log('E2E fenêtre unique et dessin : OK')
await browser.close(); server.close()
