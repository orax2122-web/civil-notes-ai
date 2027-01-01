// Word, Excel, PowerPoint : npm run build && node tests/e2e-phase3.mjs
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import assert from 'node:assert/strict'
import { reach } from './ribbon.mjs'
import { Document, Packer, Paragraph, HeadingLevel, Table, TableRow, TableCell, ImageRun, TextRun, WidthType } from 'docx'
import PptxGen from 'pptxgenjs'
import ExcelJS from 'exceljs'
import JSZip from 'jszip'

const require = createRequire(import.meta.url)
let chromium
try { ({ chromium } = require('playwright')) } catch { ({ chromium } = require(process.env.PLAYWRIGHT_PATH)) }
const out = process.env.SHOTS || '.'
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFhAJ/wlseKgAAAABJRU5ErkJggg==', 'base64')

const word = await Packer.toBuffer(new Document({ sections: [{ children: [
  new Paragraph({ text: 'Rapport de résistance des matériaux', heading: HeadingLevel.HEADING_1 }),
  new Paragraph({ children: [new TextRun('La contrainte normale vaut '), new TextRun({ text: 'σ = N / A', bold: true })] }),
  new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [['Section', 'Aire'], ['IPE 200', '28,5 cm²']].map((r) => new TableRow({ children: r.map((t) => new TableCell({ children: [new Paragraph(t)] })) })) }),
  new Paragraph({ children: [new ImageRun({ type: 'png', data: png, transformation: { width: 60, height: 40 } })] }),
  ...Array.from({ length: 70 }, (_, i) => new Paragraph(`Paragraphe numéro ${i + 1} : vérification de la flèche admissible de la poutre.`)),
] }] }))

const deck = new PptxGen()
const s1 = deck.addSlide()
s1.background = { color: 'EEF3FB' }
s1.addText('Statique des poutres', { x: 0.5, y: 0.3, w: 9, h: 1, fontSize: 32, bold: true, color: '1D4E89', align: 'center' })
s1.addText([{ text: 'Réactions d’appui', options: { bullet: true, breakLine: true } }, { text: 'Moment fléchissant', options: { bullet: true } }], { x: 0.5, y: 1.6, w: 4.5, h: 1.6, fontSize: 20 })
s1.addShape(deck.ShapeType.ellipse, { x: 6, y: 1.6, w: 1.6, h: 1.6, fill: { color: 'F59E0B' } })
s1.addShape(deck.ShapeType.rightArrow, { x: 7.8, y: 2, w: 1.5, h: 0.8, fill: { color: '15803D' } })
s1.addTable([['Charge', 'Valeur'], ['q', '12 kN/m']], { x: 0.5, y: 3.5, w: 5, fontSize: 16, border: { type: 'solid', pt: 1, color: '888888' } })
s1.addNotes('Rappeler la convention de signe.')
const s2 = deck.addSlide()
s2.addChart(deck.ChartType.bar, [{ name: 'Moment', labels: ['A', 'B', 'C'], values: [4, 9, 6] }], { x: 1, y: 0.8, w: 8, h: 4, showTitle: true, title: 'Moments (kN·m)' })
const slides = await deck.write({ outputType: 'nodebuffer' })

const book = new ExcelJS.Workbook()
const ws = book.addWorksheet('Charges')
ws.addRows([['Élément', 'Longueur', 'Charge', 'Total'], ['Poutre A', 4, 12.5], ['Poutre B', 6, 8], ['Poteau', 3, 20]])
for (const r of [2, 3, 4]) ws.getCell(`D${r}`).value = { formula: `B${r}*C${r}`, result: ws.getCell(`B${r}`).value * ws.getCell(`C${r}`).value }
ws.getCell('D5').value = { formula: 'SUM(D2:D4)', result: 158 }
ws.getCell('D5').numFmt = '0.00'
ws.getCell('A1').font = { bold: true }
book.addWorksheet('Notes').addRow(['Vérifier les unités'])
const zip = await JSZip.loadAsync(await book.xlsx.writeBuffer())
zip.file('custom/preuve.txt', 'contenu à préserver') // tout ce que l'application ne comprend pas doit survivre
const excel = await zip.generateAsync({ type: 'nodebuffer' })
for (const [n, b] of [['essai.docx', word], ['essai.pptx', slides], ['essai.xlsx', excel]]) writeFileSync(`${out}/${n}`, b)

const html = readFileSync(new URL('../dist/index.html', import.meta.url))
const server = createServer((_, res) => res.setHeader('content-type', 'text/html; charset=utf-8').end(html)).listen(0)
const browser = await chromium.launch()
const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true })).newPage()
await page.addInitScript(() => { delete window.showSaveFilePicker; if (localStorage.getItem('cn:home') === null) localStorage.setItem('cn:home', 'false') })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
await page.goto(`http://localhost:${server.address().port}`)
await page.getByText('✓ Enregistré').waitFor()
const click = async (name) => { await reach(page, name); await page.getByRole('button', { name, exact: true }).click() }
const openTab = (name) => click(name)
const openPanel = async (button) => {
  const toggle = page.getByRole('button', { name: button, exact: true })
  if ((await toggle.getAttribute(button === 'Menu' ? 'aria-expanded' : 'aria-pressed')) !== 'true') await toggle.click()
}
const openFile = () => openPanel('Fichier'), openBooks = () => openPanel('Menu')
const item = (name) => page.getByRole('menuitem', { name }).click()
const load = async (name, buffer) => {
  await page.getByTestId('office-input').setInputFiles({ name, mimeType: 'application/octet-stream', buffer })
  await page.getByRole('dialog', { name: 'Importer des documents' }).getByRole('button', { name: /^Importer \(/ }).click()
}
const download = async (trigger, file) => {
  const [d] = await Promise.all([page.waitForEvent('download'), trigger()])
  await d.saveAs(`${out}/${file}`)
  return readFileSync(`${out}/${file}`)
}

// Word
await load('Rapport.docx', word)
await page.getByText('Rapport.docx importé', { exact: false }).waitFor({ timeout: 60000 })
const count = +(await page.getByTestId('pageno').innerText()).split('/')[1]
assert.ok(count >= 2, `Word paginé (${count})`)
await page.waitForTimeout(500)
await page.screenshot({ path: `${out}/p3-word.png` })
await page.getByRole('button', { name: 'Menu', exact: true }).click()
await page.getByLabel('Rechercher').fill('IPE 200')
await page.locator('.result').first().waitFor()
await page.getByLabel('Rechercher').fill('')
await openFile()
assert.deepEqual(await download(() => item('Récupérer le fichier d’origine'), 'origine.docx'), word, 'original intact')

// PowerPoint
// Modifier le texte du fichier Word : une copie est créée, l'original reste.
{
  await page.getByRole('button', { name: '✎ Modifier le texte' }).click()
  const box = page.getByRole('dialog', { name: 'Modifier le texte' })
  const first = box.locator('textarea').first()
  await first.waitFor()
  const before = await first.inputValue()
  await first.fill(`${before} CORRIGE`)
  await box.getByRole('button', { name: 'Appliquer (1)' }).click()
  await page.getByText('« Rapport (modifié) » créé', { exact: false }).waitFor({ timeout: 60000 })
  await page.getByRole('button', { name: '✎ Modifier le texte' }).click()
  assert.equal(await box.locator('textarea').first().inputValue(), `${before} CORRIGE`, 'texte enregistré dans le fichier')
  await box.getByRole('button', { name: 'Annuler' }).click()
  await page.getByRole('button', { name: 'Enregistrer un fichier' }).click()
  await page.locator('input[name=format][value="original"]').check()
  const [got] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Enregistrer', exact: true }).click()])
  if (process.env.SHOTS) await got.saveAs(`${process.env.SHOTS}/modifie.docx`)
}
await load('Cours.pptx', slides)
await page.getByText('Cours.pptx importé', { exact: false }).waitFor({ timeout: 60000 })
assert.equal(await page.getByTestId('pageno').innerText(), 'Page 1 / 2')
await page.waitForTimeout(500)
await page.screenshot({ path: `${out}/p3-pptx.png` })
await openFile(); await item('Notes du présentateur…')
assert.match(await page.getByLabel('Texte extrait').inputValue(), /convention de signe/)
await click('OK')
await click('Page suivante'); await page.waitForTimeout(500)
await page.screenshot({ path: `${out}/p3-pptx2.png` })
await openFile(); await item(/Enregistrer sous/)
const pdf = await download(() => click('Enregistrer'), 'cours.pdf')
assert.equal(pdf.subarray(0, 4).toString(), '%PDF')

// Excel
// Excel : conversion en pages, puis tableau modifiable.
{
  await page.getByRole('button', { name: '✎ Modifier le texte' }).click()
  const box = page.getByRole('dialog', { name: 'Modifier le texte' })
  await box.locator('textarea').first().fill('TITRE CORRIGE')
  await box.getByRole('button', { name: 'Appliquer (1)' }).click()
  await page.getByText('« Cours (modifié) » créé', { exact: false }).waitFor({ timeout: 60000 })
  await page.getByRole('button', { name: 'Enregistrer un fichier' }).click()
  await page.locator('input[name=format][value="original"]').check()
  const [got] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Enregistrer', exact: true }).click()])
  if (process.env.SHOTS) await got.saveAs(`${process.env.SHOTS}/modifie.pptx`)
}
await load('Charges.xlsx', excel)
await page.getByRole('button', { name: /Convertir en PDF/ }).click()
await page.getByText('Charges.xlsx importé', { exact: false }).waitFor()
assert.equal(await page.getByTestId('pageno').innerText(), 'Page 1 / 2') // une page par feuille
await page.waitForTimeout(600)
await page.screenshot({ path: `${out}/p4-excel-pdf.png` })
await openFile(); await item(/Enregistrer sous/)
assert.equal((await download(() => click('Enregistrer'), 'charges.pdf')).subarray(0, 4).toString(), '%PDF')

await load('Charges.xlsx', excel)
await page.getByRole('button', { name: /Garder le tableau/ }).click()
await page.locator('td[data-ref="D5"]').waitFor()
assert.equal(await page.locator('td[data-ref="D5"]').innerText(), '158.00')
await page.locator('td[data-ref="D2"]').click()
assert.equal(await page.getByLabel('Contenu de la cellule').inputValue(), '=B2*C2')
await page.locator('td[data-ref="B2"]').click()
await page.getByLabel('Contenu de la cellule').fill('5'); await page.getByLabel('Contenu de la cellule').press('Enter')
await page.locator('td[data-ref="E2"]').click()
await page.getByLabel('Contenu de la cellule').fill('=D2/B2'); await page.getByLabel('Contenu de la cellule').press('Enter')
await page.getByLabel('Commentaire de la cellule').fill('charge linéique')
await page.getByLabel('Filtrer les lignes').fill('poteau')
assert.equal(await page.locator('.sheet tbody tr').count(), 2)
await page.getByLabel('Filtrer les lignes').fill('')
assert.equal(await page.locator('td[data-ref="D2"]').innerText(), '62.5', 'recalcul')
assert.equal(await page.locator('td[data-ref="D5"]').innerText(), '170.50', 'recalcul en cascade, format conservé')
assert.equal(await page.locator('td[data-ref="E2"]').innerText(), '12.5')
await page.screenshot({ path: `${out}/p3-excel.png` })
const modified = await download(() => click('Exporter XLSX'), 'modifie.xlsx')
const check = new ExcelJS.Workbook(); await check.xlsx.load(modified)
const w = check.getWorksheet('Charges')
assert.equal(w.getCell('B2').value, 5)
assert.equal(w.getCell('D2').value.formula, 'B2*C2', 'formule conservée')
assert.equal(w.getCell('D5').value.formula, 'SUM(D2:D4)', 'formule conservée')
assert.equal(w.getCell('E2').value.formula, 'D2/B2', 'nouvelle formule')
assert.equal(w.getCell('A1').font.bold, true, 'style conservé')
assert.equal(await (await JSZip.loadAsync(modified)).file('custom/preuve.txt').async('string'), 'contenu à préserver')
const csv = (await download(() => click('Exporter CSV'), 'charges.csv')).toString()
assert.match(csv, /Poutre A;5;12\.5;62\.5;12\.5/)

// Ancien format et fichier abîmé : message clair, pas de cahier vide.
await load('vieux.xls', Buffer.from('x')); await page.getByText('Ancien format .xls', { exact: false }).waitFor()
// Tous les fichiers sont acceptés : un texte se lit, un format inconnu est rangé et récupérable.
{
  const png = Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 200; const x = c.getContext('2d'); x.fillStyle = '#9cf'; x.fillRect(0, 0, 400, 200); x.fillStyle = '#000'; x.font = '30px sans-serif'; x.fillText('ancien', 40, 100); return c.toDataURL().split(',')[1] }), 'base64')
  await load('photo.png', png)
  await page.getByText('photo.png importé', { exact: false }).waitFor()
  await page.getByRole('button', { name: '✎ Retoucher l’image' }).click()
  await page.getByRole('button', { name: '↻ Tourner de 90°' }).click()
  await page.getByRole('button', { name: 'Appliquer' }).click()
  await page.getByText('Image retouchée', { exact: false }).waitFor()
  await page.getByRole('button', { name: '✎ Corriger un passage' }).click()
  const sheet = await page.getByTestId('canvas').boundingBox()
  await page.mouse.move(sheet.x + sheet.width / 2 - 60, sheet.y + sheet.height / 2 - 20); await page.mouse.down()
  await page.mouse.move(sheet.x + sheet.width / 2 + 60, sheet.y + sheet.height / 2 + 20, { steps: 8 }); await page.mouse.up()
  await page.getByLabel('Nouveau texte').fill('nouveau')
  await page.getByRole('button', { name: 'Remplacer' }).click()
  await page.getByText('Passage corrigé', { exact: false }).waitFor()
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/corrige.png` })
}
// Classer avant de combiner : tri par nom, puis glisser.
{
  const png = Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 50; c.getContext('2d').fillRect(0, 0, 25, 25); return c.toDataURL().split(',')[1] }), 'base64')
  await page.getByTestId('office-input').setInputFiles(['10.png', '2.png', '1.png'].map((name) => ({ name, mimeType: 'image/png', buffer: png })))
  const win = page.getByRole('dialog', { name: 'Importer des documents' })
  const order = async () => (await win.locator('li > b').allInnerTexts()).join(' ')
  await win.getByRole('button', { name: 'Trier par nom' }).click()
  assert.equal(await order(), '1. 1.png 2. 2.png 3. 10.png')
  const from = await win.getByRole('button', { name: 'Glisser 10.png' }).boundingBox(), to = await win.getByRole('button', { name: 'Glisser 1.png', exact: true }).boundingBox()
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2); await page.mouse.down()
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 }); await page.mouse.up()
  assert.equal(await order(), '1. 10.png 2. 1.png 3. 2.png', 'glisser change l’ordre')
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ordre.png` })
  await win.getByRole('button', { name: 'Annuler' }).click()
}
await load('consignes.txt', Buffer.from('Rendre le devoir lundi.\n'.repeat(80))); await page.getByText('consignes.txt importé : 2 page(s)', { exact: false }).waitFor()
await load('plan.dwg', Buffer.from('AC1032 plan')); await page.getByText('plan.dwg rangé', { exact: false }).waitFor()
{
  const card = page.getByRole('group', { name: 'Fichier plan.dwg' })
  const [got] = await Promise.all([page.waitForEvent('download'), card.getByRole('button', { name: 'Télécharger' }).click()])
  assert.equal(got.suggestedFilename(), 'plan.dwg')
  assert.equal((await import('node:fs')).readFileSync(await got.path(), 'utf8'), 'AC1032 plan', 'fichier rendu intact')
}
await load('casse.docx', Buffer.from('pas un zip')); await page.getByText('Importation impossible', { exact: false }).waitFor()
await load('releve.csv', Buffer.from('Point;Altitude\nA;12,5\n')); await page.getByRole('button', { name: /Garder le tableau/ }).click(); await page.locator('td[data-ref="B2"]').waitFor()

await page.reload(); await page.getByText('✓ Enregistré').waitFor()
await page.locator('td[data-ref="B2"]').waitFor()
assert.deepEqual(errors, [])
console.log('E2E phase 3 : OK')
await browser.close(); server.close()
