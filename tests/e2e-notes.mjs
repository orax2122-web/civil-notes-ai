// Prise de notes : gomme partielle, copier-coller entre pages, passage de page par glissement, audio.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH ?? 'playwright')
const html = readFileSync(new URL('../dist/index.html', import.meta.url))
const server = createServer((q, r) => (q.url === '/' ? r.setHeader('content-type', 'text/html; charset=utf-8').end(html) : r.writeHead(404).end())).listen(0)
const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] })
const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: ['microphone'] })
const page = await context.newPage()
await page.addInitScript(() => { if (localStorage.getItem('cn:home') === null) localStorage.setItem('cn:home', 'false') })
const errors = []; page.on('pageerror', (e) => errors.push(e.message))
await page.goto(`http://localhost:${server.address().port}/`)
await page.getByText('✓ Enregistré').waitFor().catch(async (e) => { console.log('PAGE', errors, (await page.locator('body').innerText()).slice(0, 300)); throw e })

const click = (name) => page.getByRole('button', { name, exact: true }).click()
const cdp = await context.newCDPSession(page)
const box = await page.getByTestId('canvas').boundingBox()
const pen = (type, x, y, buttons) => cdp.send('Input.dispatchMouseEvent', { type, x: box.x + x, y: box.y + y, button: 'left', buttons, pointerType: 'pen', force: 0.6 })
const stroke = async (points) => {
  await pen('mousePressed', ...points[0], 1)
  for (const p of points.slice(1)) for (let i = 1; i <= 8; i++) {
    const q = points[points.indexOf(p) - 1]
    await pen('mouseMoved', q[0] + ((p[0] - q[0]) * i) / 8, q[1] + ((p[1] - q[1]) * i) / 8, 1)
  }
  await pen('mouseReleased', ...points.at(-1), 0)
}
const pages = async () => {
  await page.waitForTimeout(600)
  return page.evaluate(() => new Promise((res) => {
    indexedDB.open('civil-notes-ai').onsuccess = (e) => {
      const t = e.target.result.transaction(['pages', 'notebooks'])
      t.objectStore('notebooks').getAll().onsuccess = (n) => t.objectStore('pages').getAll().onsuccess = (p) => res(n.target.result[0].pageIds.map((id) => p.target.result.find((x) => x.id === id)))
    }
  }))
}
const strokes = async (i = 0) => (await pages())[i].elements.filter((e) => e.type === 'stroke')
const number = () => page.getByTestId('pageno').textContent()

// Gomme : seule la partie touchée disparaît.
await stroke([[200, 200], [600, 200]])
assert.equal((await strokes()).length, 1)
await click('Gomme'); await stroke([[400, 170], [400, 230]])
let s = await strokes()
assert.equal(s.length, 2, 'trait coupé en deux')
await click('Annuler'); assert.equal((await strokes()).length, 1, 'annulation')
await click('Rétablir'); assert.equal((await strokes()).length, 2)

// Copier une sélection et la coller sur une autre page.
await click('Sélection'); await stroke([[150, 140], [660, 140], [660, 260], [150, 260], [150, 140]])
await click('Copier')
await click('+ Page'); await page.getByText('Page 2 / 2').waitFor()
await click('📋 Coller')
const source = await strokes(0), pasted = await strokes(1)
assert.equal(pasted.length, 2, 'collé')
assert.deepEqual(pasted[0].pts[0], source[0].pts[0], 'même position sur une autre page')

// Glisser la feuille au-delà du bas : page suivante, créée si la dernière n'est pas vide.
await click('Déplacer la page')
const up = () => stroke([[500, 500], [500, 60]])
for (let i = 0; i < 6 && (await number()) === 'Page 2 / 2'; i++) await up()
assert.equal(await number(), 'Page 3 / 3', 'nouvelle page')
for (let i = 0; i < 6; i++) await up()
assert.equal(await number(), 'Page 3 / 3', 'pas de pages vides en série')
for (let i = 0; i < 8 && (await number()) === 'Page 3 / 3'; i++) await stroke([[500, 60], [500, 500]])
assert.equal(await number(), 'Page 2 / 3', 'page précédente')

// Audio : enregistré, attaché à la page, réécoutable, supprimable.
await click('Insertion'); await click('Enregistrer l’audio')
await page.getByRole('button', { name: 'Arrêter l’enregistrement' }).waitFor()
await click('Affichage'); await page.waitForTimeout(2200)
await click('Arrêter l’enregistrement')
await page.getByText('Enregistrement ajouté à la page.').waitFor()
const audio = (await pages())[1].audio
assert.equal(audio.length, 1); assert.ok(audio[0].seconds >= 2)
await click('Écouter les enregistrements')
await page.locator('.recording audio').waitFor()
if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/audio.png` })
await page.locator('.recording').getByRole('button', { name: 'Supprimer' }).click(); await click('Confirmer la suppression')
await page.getByText('Aucun enregistrement.').waitFor()
await click('OK')

// Appui long : sélection de plusieurs documents, puis déplacement et combinaison.
{
  await page.reload()
  await page.getByTestId('canvas').waitFor()
  if (!(await page.getByTestId('home').count())) await click('Mes notes')
  const home = page.getByTestId('home')
  await home.waitFor()
  const cards = home.locator('.note-card.holdable')
  while (await cards.count() < 3) { await home.getByRole('button', { name: '＋ Nouvelle note' }).click(); await page.getByRole('textbox').last().fill('Essai ' + await cards.count()); await page.keyboard.press('Enter'); await page.waitForTimeout(400); await click('Mes notes'); await home.waitFor() }
  const hold = async (i) => { const b = await cards.nth(i).locator('.thumb').boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up() }
  await hold(0)
  const bar = home.getByRole('toolbar', { name: 'Documents sélectionnés' })
  await bar.getByText('1 sélectionné').waitFor()
  await cards.nth(1).locator('.open').click()
  await bar.getByText('2 sélectionnés').waitFor()
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/selection.png` })
  await bar.getByRole('button', { name: '📚 Combiner' }).click()
  const merge = page.getByRole('dialog', { name: 'Combiner des cahiers' })
  assert.equal(await merge.locator('ol li').count(), 2, 'les documents choisis sont prêts à classer')
  await merge.getByRole('button', { name: 'Annuler' }).click()
  await hold(0)
  await bar.getByRole('button', { name: '📁 Déplacer' }).click()
  await page.getByRole('dialog', { name: 'Choisir un dossier' }).getByRole('button', { name: 'Hors de tout dossier' }).click()
  await page.getByText('1 document(s) déplacé(s).').waitFor()
  assert.equal(await bar.count(), 0)
}
assert.deepEqual(errors, [])
console.log('E2E prise de notes : OK')
await browser.close(); server.close()
