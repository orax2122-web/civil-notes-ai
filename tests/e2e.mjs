// Parcours réel dans Chromium : npm run build && npm run test:e2e
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import assert from 'node:assert/strict'
import { reach } from './ribbon.mjs'

const require = createRequire(import.meta.url)
let chromium
try { ({ chromium } = require('playwright')) } catch { ({ chromium } = require(process.env.PLAYWRIGHT_PATH)) }

const html = readFileSync(new URL('../dist/index.html', import.meta.url))
const server = createServer((_, res) => res.setHeader('content-type', 'text/html; charset=utf-8').end(html)).listen(0)
const browser = await chromium.launch()
const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true, acceptDownloads: true })).newPage()
await page.addInitScript(() => { delete window.showSaveFilePicker; if (localStorage.getItem('cn:home') === null) localStorage.setItem('cn:home', 'false') })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
await page.goto(`http://localhost:${server.address().port}/`)
await page.getByText('✓ Enregistré').waitFor()
const cdp = await page.context().newCDPSession(page)
const box = await page.getByTestId('canvas').boundingBox()

async function stroke(points, type = 'pen', hold = 0) {
  const send = (t, [x, y], buttons) => cdp.send('Input.dispatchMouseEvent', { type: t, x: box.x + x, y: box.y + y, button: 'left', buttons, pointerType: type, force: 0.6 })
  await send('mousePressed', points[0], 1)
  for (let i = 1; i < points.length; i++)
    for (let k = 1; k <= 12; k++) await send('mouseMoved', [points[i - 1][0] + ((points[i][0] - points[i - 1][0]) * k) / 12, points[i - 1][1] + ((points[i][1] - points[i - 1][1]) * k) / 12], 1)
  if (hold) await page.waitForTimeout(hold)
  await send('mouseReleased', points.at(-1), 0)
}
const elements = async () => {
  await page.getByText('✓ Enregistré').waitFor()
  return page.evaluate(() => new Promise((res) => {
    indexedDB.open('civil-notes-ai').onsuccess = (e) => {
      e.target.result.transaction('pages').objectStore('pages').getAll().onsuccess = (x) => res(x.target.result.flatMap((p) => p.elements))
    }
  }))
}
const click = async (name) => { await reach(page, name); await page.getByRole('button', { name, exact: true }).click() }
const openTab = (name) => click(name)
const openPanel = async (button) => {
  const toggle = page.getByRole('button', { name: button, exact: true })
  if ((await toggle.getAttribute(button === 'Menu' ? 'aria-expanded' : 'aria-pressed')) !== 'true') await toggle.click()
}
const openFile = () => openPanel('Fichier'), openBooks = () => openPanel('Menu')

await stroke([[200, 100], [300, 140], [380, 110]])
assert.equal((await elements()).length, 1, 'trait au stylet')
await reach(page, 'Dessin au doigt')
assert.equal(await page.getByRole('button', { name: 'Dessin au doigt' }).getAttribute('aria-pressed'), 'false', 'stylet détecté')
await page.getByRole('button', { name: 'Accueil', exact: true }).click()

// Doigt : déplace la page sans écrire
const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: box.x + x, y: box.y + y }] })
await page.waitForTimeout(700)
await touch('touchStart', 300, 300); await touch('touchMove', 300, 340); await touch('touchEnd')
assert.equal((await elements()).length, 1, 'le doigt n’écrit pas')

await stroke([[150, 250], [450, 250]], 'pen', 800)
assert.equal((await elements()).at(-1).pts.length, 2, 'droite redressée')
await click('Annuler'); assert.equal((await elements()).length, 1, 'annuler')
await click('Rétablir'); assert.equal((await elements()).length, 2, 'rétablir')

await click('Rectangle'); await stroke([[500, 300], [650, 400]])
assert.equal((await elements()).length, 3)
await click('Gomme'); await stroke([[500, 330], [500, 360]])
assert.equal((await elements()).length, 2, 'gomme')

await click('Sélection'); await stroke([[100, 200], [500, 200], [500, 300], [100, 300], [100, 200]])
await page.getByText('1 objet(s)').waitFor()
const before = (await elements()).find((e) => e.pts?.length === 2 && e.type === 'stroke').pts[0][1]
await stroke([[300, 250], [300, 350]])
assert.ok((await elements()).find((e) => e.pts?.length === 2 && e.type === 'stroke').pts[0][1] > before + 30, 'déplacement')

await click('Texte'); await page.mouse.click(box.x + 200, box.y + 450)
await page.getByLabel('Texte de la note').fill('Moment fléchissant')
await page.keyboard.press('Escape')
assert.ok((await elements()).some((e) => e.text === 'Moment fléchissant'), 'texte')
await page.getByLabel('Rechercher').fill('flechissant')
await page.getByText('Mon premier cahier', { exact: true }).first().waitFor()
await page.getByLabel('Rechercher').fill('')

await click('+ Page'); await page.getByText('Page 2 / 2').waitFor()
await click('Modèle de page'); await page.getByLabel('Modèle', { exact: true }).selectOption('axes'); await click('OK')
await click('+ Dossier'); await page.getByLabel('Nom').fill('TEST100'); await click('OK')
await click('+ Cahier'); await page.getByLabel('Nom').fill('Statique'); await click('OK')

// Rechargement immédiat après la dernière action : rien ne doit être perdu.
await page.reload(); await page.getByText('✓ Enregistré').waitFor()
await page.getByText('📁 TEST100').waitFor()
assert.equal((await elements()).length, 3, 'persistance après rechargement')

const [download] = await Promise.all([page.waitForEvent('download'), openFile().then(() => page.getByRole('menuitem', { name: /Créer une copie de secours/ }).click())])
const backup = JSON.parse(readFileSync(await download.path(), 'utf8'))
assert.equal(backup.pages.length, 3, 'sauvegarde complète')

// Règle : un trait tremblé tracé contre son bord doit ressortir parfaitement droit.
await openBooks()
await page.getByText('Statique', { exact: false }).filter({ hasText: '📓' }).first().click()
await click('Stylo'); await click('Règle'); await click('Ajuster à l\'écran')
const c = await page.getByTestId('canvas').boundingBox()
Object.assign(box, c)
const zoom = Math.min((c.width - 24) / (210 * 96 / 25.4), 2)
const edge = 12 + c.height / 2 - 34 * zoom
const n = (await elements()).length
await stroke([[c.width / 2 - 100, edge - 6], [c.width / 2, edge + 7], [c.width / 2 + 100, edge - 5]])
const all = await elements()
assert.equal(all.length, n + 1, 'trait contre la règle')
const ys = all.find((e) => e.type === 'stroke' && Math.abs(e.pts[0][1] - e.pts.at(-1)[1]) < 0.01).pts.map((p) => p[1])
assert.ok(Math.max(...ys) - Math.min(...ys) < 0.01, 'règle')

// Compas : la mine tournée d'un tour trace un cercle de rayon constant.
{
  await click('Règle'); await click('Affichage'); await click('Compas')
  const R = 40 * 96 / 25.4, cx = (210 * 96 / 25.4) / 2, cy = Math.min(297 * 96 / 25.4, c.height / zoom / 2)
  const onScreen = (a) => [c.width / 2 + R * zoom * Math.cos(a), 12 + (cy + R * Math.sin(a)) * zoom]
  const before = (await elements()).length
  await stroke(Array.from({ length: 25 }, (_, i) => onScreen((i * 2 * Math.PI) / 24)))
  const after = await elements()
  assert.equal(after.length, before + 1, 'compas : un trait')
  const circle = after.find((e) => e.type === 'stroke' && e.pts.length > 100 && e.pts.every(([x, y]) => Math.abs(Math.hypot(x - cx, y - cy) - R) < 1))
  assert.ok(circle, 'compas : cercle de 4 cm')
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/compas.png` })
  // Le cercle tracé se déplace ailleurs sur la feuille, puis le stylo revient.
  await click('✥ Déplacer le tracé')
  await page.getByText('1 objet(s)').waitFor()
  const start = onScreen(Math.PI)
  await stroke([start, [start[0] + 60, start[1] + 90]])
  await page.waitForTimeout(400)
  const moved = (await elements()).find((e) => e.id === circle.id)
  assert.ok(Math.abs(moved.pts[0][0] - circle.pts[0][0] - 60 / zoom) < 3 && Math.abs(moved.pts[0][1] - circle.pts[0][1] - 90 / zoom) < 3, 'compas : cercle déplacé')
  await click('Fermer')
  await click('Accueil')
  assert.equal(await page.getByRole('button', { name: 'Stylo', exact: true }).getAttribute('aria-pressed'), 'true', 'retour au stylo')
  await click('Affichage')
  await click('Compas'); await click('Règle')
}

// Équerre et rapporteur : ils s'affichent et un trait contre la base ressort droit.
for (const [name, offset] of [['Équerre', 100], ['Rapporteur', 80]]) {
  await click('Règle'); await click(name)
  const y = 12 + c.height / 2 + offset * zoom
  const before = (await elements()).length
  await stroke([[c.width / 2 - 60, y + 4], [c.width / 2, y + 12], [c.width / 2 + 60, y + 3]])
  const after = await elements()
  assert.equal(after.length, before + 1, name)
  const straight = after.filter((e) => e.type === 'stroke').some((e) => { const v = e.pts.map((p) => p[1]); return Math.max(...v) - Math.min(...v) < 0.01 && Math.abs(v[0] - (12 + c.height / 2) / zoom) > 40 })
  assert.ok(straight, `${name} : trait droit`)
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` })
  await click(name); await click('Règle')
}

// Image de fond : seulement derrière « Mes notes », réglée puis retirée.
{
  const png = await page.evaluate(() => { const cv = document.createElement('canvas'); cv.width = 400; cv.height = 300; const g = cv.getContext('2d'); const f = g.createLinearGradient(0, 0, 400, 300); f.addColorStop(0, '#0ea5e9'); f.addColorStop(1, '#16a34a'); g.fillStyle = f; g.fillRect(0, 0, 400, 300); return cv.toDataURL().split(',')[1] })
  await click('Options')
  await page.getByTestId('wallpaper-input').setInputFiles({ name: 'fond.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  const home = page.getByTestId('home'), look = () => home.evaluate((e) => getComputedStyle(e).backgroundImage)
  await page.locator('.home.pictured').waitFor()
  await page.getByLabel('Intensité de l’image de fond').fill('50')
  assert.match(await look(), /blob:/)
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/fond.png` })
  await click('Retirer le fond')
  assert.equal(await look(), 'none')
  assert.ok(await home.isVisible(), 'on reste sur Mes notes')
  await click('Reprendre'); await click('Accueil'); await click('Stylo')
}

// Thèmes sombres : la palette et la feuille sombre s'appliquent puis se retirent.
{
  await click('Options'); await click('Thème Forêt')
  const look = () => page.evaluate(() => ({ ...document.documentElement.dataset, panel: getComputedStyle(document.documentElement).getPropertyValue('--panel').trim() }))
  assert.deepEqual(await look(), { theme: 'dark', palette: 'forest', paper: 'light', panel: '#10261a' })
  await click('Feuille sombre')
  assert.match(await page.getByTestId('canvas').evaluate((e) => getComputedStyle(e).filter), /invert/)
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/theme.png` })
  await click('Feuille sombre'); await click('Mode clair'); await click('Accueil'); await click('Stylo')
}

// Page précédente / suivante et Annuler / Rétablir : disponibles dans chaque onglet, calculatrice ouverte comprise.
{
  await click('+ Page')
  const number = () => page.getByTestId('pageno').textContent()
  const last = await number()
  for (const tab of ['Accueil', 'Insertion', 'Outils', 'Affichage', 'Options']) {
    await click(tab); await click('Page précédente')
    assert.notEqual(await number(), last, `précédente depuis ${tab}`)
    await click('Page suivante')
    assert.equal(await number(), last, `suivante depuis ${tab}`)
    assert.ok(await page.getByRole('button', { name: 'Annuler', exact: true }).isVisible(), `annuler depuis ${tab}`)
  }
  const corner = async (name) => page.getByRole('button', { name, exact: true }).boundingBox()
  const undo = await corner('Annuler'), redo = await corner('Rétablir')
  assert.ok(Math.abs(undo.y - redo.y) < 1 && redo.x > undo.x, 'les deux flèches sont côte à côte')
  await click('Outils'); await click('Calculatrice scientifique')
  await click('Page précédente'); assert.notEqual(await number(), last, 'précédente avec la calculatrice')
  await click('Page suivante'); assert.equal(await number(), last, 'suivante avec la calculatrice')
  await click('Fermer'); await click('Supprimer la page')
  const confirm = page.getByRole('dialog').getByRole('button', { name: 'Supprimer' })
  if (await confirm.count()) await confirm.click()
  await click('Accueil'); await click('Stylo')
}

// Bouton du S Pen : enfoncé au contact, puis enfoncé après le contact.
await click('Règle'); await click('Stylo')

// Post-it : créé, écrit au stylet et au clavier, déplacé avec son contenu, épargné par la gomme.
{
  await click('+ Page'); await click('Insertion'); await click('Post-it rose')
  await page.waitForTimeout(600)
  let els = await elements()
  const note = els.find((e) => e.type === 'note')
  assert.ok(note, 'post-it créé')
  await click('Écrire au clavier')
  await page.getByLabel('Texte du post-it').fill('Revoir le moment fléchissant'); await click('OK')
  await click('Accueil'); await click('Stylo') // la hauteur du ruban dépend de l'onglet
  const board = await page.getByTestId('canvas').boundingBox()
  Object.assign(box, board)
  const k = Math.min((board.width - 24) / (210 * 96 / 25.4), 2)
  const at = (wx, wy) => [(board.width - 210 * 96 / 25.4 * k) / 2 + wx * k, 12 + wy * k]
  await click('Accueil'); await click('Stylo')
  const strokes = async () => (await elements()).filter((e) => e.type === 'stroke')
  const before = (await strokes()).length
  await stroke([at(note.x + 40, note.y + 110), at(note.x + 100, note.y + 130), at(note.x + 150, note.y + 112)])
  await page.waitForTimeout(600)
  assert.equal((await strokes()).length, before + 1, 'écriture sur le post-it')
  await click('Gomme'); await stroke([at(note.x + 20, note.y + 40), at(note.x + 60, note.y + 40)])
  await click('Sélection'); await stroke([at(note.x + 180, note.y + 150), at(note.x + 180, note.y + 150)])
  await stroke([at(note.x + 180, note.y + 150), at(note.x + 230, note.y + 200)])
  await page.waitForTimeout(600)
  els = await elements()
  const moved = els.find((e) => e.type === 'note'), ink = els.filter((e) => e.type === 'stroke').at(-1)
  assert.equal(els.filter((e) => e.type === 'stroke').length, before + 1, 'la gomme a épargné le post-it et l’écriture')
  assert.equal(moved.text, 'Revoir le moment fléchissant')
  assert.ok(moved.x - note.x > 30, 'post-it déplacé')
  assert.ok(ink.pts[0][0] >= moved.x && ink.pts[0][0] <= moved.x + moved.w && ink.pts[0][1] >= moved.y, 'l’écriture suit le post-it')
  // Marque-page : posé, listé puis retiré.
  await click('Marque-page')
  await page.getByLabel('Nom du marque-page').fill('Examen'); await page.getByLabel('vert', { exact: true }).check(); await click('Marquer cette page')
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/postit.png` })
  await click('Page précédente'); await click('Marque-page')
  await page.getByRole('button', { name: /^Examen/ }).click()
  await click('Marque-page')
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/marque.png` })
  await click('Retirer de cette page')
  await click('Supprimer la page'); await page.getByRole('dialog').getByRole('button', { name: 'Supprimer' }).click()
  await click('Accueil'); await click('Stylo')
}

const pen = (type, x, y, button, buttons) => cdp.send('Input.dispatchMouseEvent', { type, x: box.x + x, y: box.y + y, button, buttons, pointerType: 'pen', force: 0.6 })
for (const late of [false, true]) {
  await stroke([[100, 500], [200, 500]])
  const count = (await elements()).length
  await pen('mousePressed', late ? 150 : 150, late ? 440 : 470, late ? 'left' : 'right', late ? 1 : 2)
  for (let y = late ? 440 : 470; y <= 530; y += 5) await pen('mouseMoved', 150, y, late ? 'left' : 'right', late ? 3 : 2)
  await pen('mouseReleased', 150, 530, late ? 'left' : 'right', 0)
  assert.equal((await elements()).length, count + 1, late ? 'bouton après le contact' : 'bouton au contact') // trait coupé en deux
}

// Comportement supposé de la tablette : contact signalé par des mouvements seuls, sans « pointerdown ».
await stroke([[100, 230], [200, 230]])
const total = (await elements()).length
await page.evaluate(({ x, y }) => {
  const el = document.querySelector('[data-testid=canvas]')
  const move = (dy, buttons) => el.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'pen', pointerId: 77, clientX: x, clientY: y + dy, buttons }))
  for (let dy = -30; dy <= 30; dy += 5) move(dy, 1)
  move(30, 0)
}, { x: box.x + 150, y: box.y + 230 })
assert.equal((await elements()).length, total + 1, 'contact sans pointerdown = gomme')

// Cercle tracé lentement (petits pas sur plus d'une seconde), puis stylet immobile.
await click('Stylo')
const at = (i) => [350 + 70 * Math.cos(i / 40 * 6.28 + 0.8), 350 + 70 * Math.sin(i / 40 * 6.28 + 0.8)]
await pen('mousePressed', ...at(0), 'left', 1)
for (let i = 0; i < 40; i++) for (let k = 1; k <= 10; k++) { await pen('mouseMoved', ...at(i + k / 10), 'left', 1); await page.waitForTimeout(4) }
await page.waitForTimeout(800)
await pen('mouseReleased', ...at(40), 'left', 0)
assert.equal((await elements()).filter((e) => e.kind === 'ellipse').length, 1, 'cercle lent')

// Geste sans « pointerup » : le trait suivant doit quand même apparaître.
const n0 = (await elements()).length
await pen('mousePressed', 500, 500, 'left', 1); await pen('mouseMoved', 560, 520, 'left', 1)
await stroke([[500, 560], [580, 590]])
assert.equal((await elements()).length, n0 + 2, 'écriture non bloquée')

// Pause au milieu d'un trait, puis on continue : rien ne doit être perdu.
await pen('mousePressed', 420, 420, 'left', 1)
for (let x = 420; x <= 520; x += 5) await pen('mouseMoved', x, 420, 'left', 1)
await page.waitForTimeout(800)
for (let x = 520; x <= 620; x += 5) await pen('mouseMoved', x, 420 + (x - 520) / 2, 'left', 1)
await pen('mouseReleased', 620, 470, 'left', 0)
const resumed = (await elements()).at(-1)
assert.equal(resumed.type, 'stroke', 'pause puis reprise')
assert.ok(resumed.pts.at(-1)[0] - resumed.pts[0][0] > 150, 'trait complet')

await click('Options'); await page.getByRole('button', { name: 'Diagnostic S Pen' }).click()
await pen('mousePressed', 200, 600, 'right', 2); await pen('mouseReleased', 200, 600, 'right', 0)
assert.match(await page.getByTestId('diag').innerText(), /down pen b=2 bs=2/, 'diagnostic')

// Menu Fichier › Enregistrer sous
const item = (name) => page.getByRole('menuitem', { name }).click()
const saveAs = async (format) => {
  await openFile(); await item(/Enregistrer sous/)
  await page.getByLabel('Nom du fichier').fill('Devoir 3')
  await page.locator(`input[name=format][value="${format}"]`).check()
}
for (const [format, ext, magic] of [['pdf', 'pdf', '%PDF'], ['png', 'png', '\x89PNG'], ['cn', 'json', '{"ap'], ['docx', 'docx', 'PK\x03\x04'], ['pptx', 'pptx', 'PK\x03\x04'], ['xlsx', 'xlsx', 'PK\x03\x04']]) {
  await saveAs(format)
  const [d] = await Promise.all([page.waitForEvent('download'), click('Enregistrer')])
  assert.equal(d.suggestedFilename(), `Devoir 3.${ext}`)
  const bytes = readFileSync(await d.path())
  assert.equal(bytes.subarray(0, 4).toString('latin1'), magic, format)
  if (process.env.SHOTS && ['pdf', 'docx', 'pptx', 'xlsx'].includes(format)) await d.saveAs(`${process.env.SHOTS}/essai.${ext}`)
}
await saveAs('copy'); await click('Enregistrer')
await page.getByText('Copie créée').waitFor()

// Calculatrice
await openTab('Outils'); await page.locator('.ribbon').getByRole('button', { name: 'Calculatrice scientifique' }).click(); await page.getByRole('button', { name: 'Calculatrice', exact: true }).click()
for (const k of ['sin', '3', '0', ')', '×', '1', '2', '=']) await page.locator('.keys').getByRole('button', { name: k, exact: true }).click()
assert.equal(await page.getByTestId('calc-result').innerText(), '= 6')
await click('Insérer dans la page')
assert.ok((await elements()).some((e) => e.text === 'sin(30)×12 = 6'), 'résultat inséré')
const key = (k) => page.locator('.keys').getByRole('button', { name: k, exact: true }).click()
for (const k of ['C', 'sin', '3', '0', ')', 'x²', '=']) await key(k)
assert.equal(await page.getByTestId('calc-result').innerText(), '= 0,25')
for (const k of ['×', '8', '=']) await key(k)
assert.equal(await page.getByTestId('calc-result').innerText(), '= 2', 'Ans réutilisé')
for (const k of ['2nd', 'sin⁻¹', '0', ',', '5', ')', '=']) await key(k)
assert.match(await page.getByTestId('calc-result').innerText(), /^= 30/)
if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/calc.png` })
await click('Fermer la calculatrice')

// Outils d'ingénierie
const tool = async (name) => { await openTab('Outils'); await page.locator('.ribbon').getByRole('button', { name }).click() }
const dialog = page.getByRole('dialog')
await tool(/Conversion/)
await dialog.getByLabel('Valeur').fill('235')
await click('Convertir')
assert.match(await page.getByTestId('report').innerText(), /235 MPa = 34.?083,87 psi/)
await click('Insérer dans la page')
await tool(/Graphique/)
await click('Tracer')
await dialog.getByAltText('Aperçu').waitFor()
await click('Nouvelle page')
await page.waitForTimeout(500)
assert.equal((await elements()).filter((e) => e.type === 'image').length, 1, 'graphique inséré')
await tool(/Statistiques/)
await dialog.getByLabel('Valeurs x').fill('0 1 2')
await dialog.getByLabel('Valeurs y').fill('1 3 5')
await click('Calculer')
assert.match(await page.getByTestId('report').innerText(), /a = 2 ; b = 1 ; R² = 1/)
await dialog.getByRole('button', { name: 'Fermer' }).click()
await tool(/^Poutre$/)
await click('Calculer')
assert.match(await dialog.getByRole('alert').innerText(), /insuffisante/)
await dialog.getByLabel('Portée').fill('6')
await dialog.getByLabel('Valeur 1').fill('10')
await dialog.getByLabel('Fin 1').fill('6')
await dialog.getByLabel('Module E').fill('210')
await dialog.getByLabel('Inertie I').fill('8356')
await click('Calculer')
assert.match(await page.getByTestId('report').innerText(), /RA = 30 kN ;  RB = 30 kN/)
if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/beam.png` })
await click('Nouvelle page')
await page.waitForTimeout(800)
if (process.env.SHOTS) {
  await click('Menu'); await click("Ajuster à l'écran").catch(() => {})
  await page.setViewportSize({ width: 800, height: 1400 }); await page.waitForTimeout(500)
  await page.screenshot({ path: `${process.env.SHOTS}/beam-page.png` })
  await page.setViewportSize({ width: 1280, height: 800 })
}

if (process.env.SHOTS) {
  await openFile(); await page.screenshot({ path: `${process.env.SHOTS}/menu.png` }); await page.mouse.click(700, 500)
  await page.screenshot({ path: `${process.env.SHOTS}/regle.png` })

  await openBooks()
  await page.getByRole('button', { name: /Mon premier cahier/ }).first().click()
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${process.env.SHOTS}/paysage.png` })
  await page.getByRole('button', { name: 'Page suivante' }).click()
  await click('Mode sombre')
  await page.setViewportSize({ width: 800, height: 1200 })
  await click('Ajuster à l\'écran')
  await page.screenshot({ path: `${process.env.SHOTS}/portrait.png` })
}
// « Mes notes » : les trois points déplacent, renomment et suppriment un cahier.
{
  await click('Mes notes')
  const names = () => page.getByTestId('all-notes').locator('.open b').allTextContents()
  const start = await names()
  const last = start.at(-1)
  await page.getByTestId('all-notes').getByRole('button', { name: `Options : ${last}` }).click()
  await click('✋ Déplacer')
  // La suite vérifie aussi la corbeille et les dossiers.
  const cards = page.getByTestId('movable'), order = () => cards.locator('b').allTextContents()
  assert.deepEqual(await order(), start)
  // Le stylet prend la dernière carte et la lâche sur la première.
  const from = await cards.last().boundingBox(), to = await cards.first().boundingBox()
  const nib = (type, x, y, buttons) => cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, pointerType: 'pen', force: 0.6 })
  await nib('mousePressed', from.x + from.width / 2, from.y + 80, 1)
  for (let k = 1; k <= 10; k++) await nib('mouseMoved', from.x + from.width / 2 + ((to.x - from.x) * k) / 10, from.y + 80 + ((to.y - from.y) * k) / 10, 1)
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/points.png` })
  await nib('mouseReleased', to.x + to.width / 2, to.y + 80, 0)
  assert.deepEqual(await order(), [last, ...start.slice(0, -1)], 'glissé au début')
  await click('Terminé')
  assert.deepEqual(await names(), [last, ...start.slice(0, -1)], 'rangement conservé')
  await click('＋ Nouvelle note'); await page.getByRole('dialog').getByRole('textbox').fill('À jeter'); await click('OK')
  await click('Mes notes')
  await page.getByTestId('all-notes').getByRole('button', { name: 'Options : À jeter' }).click()
  await click('🗑 Supprimer'); await page.getByRole('dialog').getByRole('button', { name: 'Supprimer' }).click()
  await page.waitForTimeout(300)
  assert.ok(!(await names()).includes('À jeter'), 'supprimé')
  await page.setViewportSize({ width: 1280, height: 800 }); await click('Reprendre'); await click('Mes notes')
  const side = page.getByRole('navigation', { name: 'Classement des notes' })
  if (!(await side.count())) await click('Afficher les dossiers')
  const open = async (name) => { if (!(await side.count())) await click('Afficher les dossiers'); await side.getByRole('button', { name }).first().click() }
  // Corbeille : la note s'y retrouve, se restaure, puis s'efface définitivement.
  await open(/Corbeille/)
  await click('Restaurer À jeter')
  await open(/Toutes les notes/); assert.ok((await names()).includes('À jeter'), 'restaurée')
  await page.getByTestId('all-notes').getByRole('button', { name: 'Options : À jeter' }).click()
  await click('🗑 Supprimer'); await page.getByRole('dialog').getByRole('button', { name: 'Supprimer' }).click()
  await open(/Corbeille/); await click('Vider la corbeille')
  await page.getByRole('dialog').getByRole('button', { name: 'Supprimer' }).click()
  await page.getByText('La corbeille est vide.').waitFor()
  // Dossiers : créé, rempli, compté, puis supprimé sans perdre la note.
  if (!(await side.count())) await click('Afficher les dossiers'); await click('Gérer les dossiers'); await side.getByRole('button', { name: /Nouveau dossier/ }).click()
  await page.getByRole('dialog').getByRole('textbox').fill('Session hiver 2027'); await click('OK')
  await click('Terminer la gestion')
  await open(/Toutes les notes/)
  await page.getByTestId('all-notes').getByRole('button', { name: `Options : ${last}` }).click()
  await page.getByRole('button', { name: /Ranger dans un dossier/ }).click()
  await page.getByRole('dialog', { name: 'Choisir un dossier' }).getByRole('button', { name: 'Session hiver 2027' }).click(); await click('Ranger ici')
  await open(/Session hiver 2027/)
  assert.deepEqual(await names(), [last], 'contenu du dossier')
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/dossiers.png` })
  if (!(await side.count())) await click('Afficher les dossiers')
  await click('Gérer les dossiers'); await click('Supprimer le dossier Session hiver 2027')
  await page.getByRole('dialog').getByRole('button', { name: 'Supprimer' }).click()
  assert.ok((await names()).includes(last), 'note conservée')
  await click('Reprendre')
}

assert.deepEqual(errors, [])
console.log('E2E : OK')
await browser.close(); server.close()
