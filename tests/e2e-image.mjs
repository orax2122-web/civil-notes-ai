// Image importée dans un document : on la prend en main, on la déplace, on la met en paysage ou en portrait.
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { PDFDocument, rgb } from 'pdf-lib'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH ?? 'playwright')
const html = readFileSync(new URL('../dist/index.html', import.meta.url))
const server = createServer((q, r) => (q.url === '/' ? r.setHeader('content-type', 'text/html; charset=utf-8').end(html) : r.writeHead(404).end())).listen(0)
const pdf = await PDFDocument.create()
for (let i = 0; i < 2; i++) pdf.addPage([595, 842]).drawRectangle({ x: 50, y: 60, width: 100, height: 60, color: rgb(0.2, 0.3, 0.6) })
const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true })
const page = await context.newPage()
const errors = []; page.on('pageerror', (e) => errors.push(e.message))
await page.goto(`http://localhost:${server.address().port}/`)
await page.getByTestId('canvas').waitFor()
await page.getByTestId('office-input').setInputFiles({ name: 'cours.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()) })
await page.getByRole('dialog', { name: 'Importer des documents' }).getByRole('button', { name: /^Importer \(/ }).click()
await page.getByText('2 page(s) importée(s)', { exact: false }).waitFor()
const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 200; const x = c.getContext('2d'); x.fillStyle = '#c0392b'; x.fillRect(0, 0, 400, 200); x.fillStyle = '#fff'; x.fillRect(20, 20, 80, 40); return c.toDataURL().split(',')[1] })
await page.getByTestId('image-input').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
const image = () => page.evaluate(() => new Promise((ok) => {
  const open = indexedDB.open('civil-notes-ai')
  open.onsuccess = () => { const q = open.result.transaction('pages').objectStore('pages').getAll(); q.onsuccess = () => { const p = q.result.find((p) => p.pdf?.index === 0); ok({ count: p.elements.length, ...p.elements.find((e) => e.type === 'image') }) } }
}))
const chosen = page.getByRole('button', { name: 'Retoucher', exact: true })
await chosen.waitFor()
await page.waitForTimeout(600)
const first = await image()
assert.ok(first.w > first.h, 'la photo arrive en paysage')
const box = await page.getByTestId('canvas').boundingBox()
const scale = (box.width - 24) / (595 * 96 / 72), left = box.x + 12, top = box.y + 12
const at = (e) => [left + (e.x + e.w / 2) * scale, top + (e.y + e.h / 2) * scale]
const drag = async ([x, y], dx, dy) => { await page.mouse.move(x, y); await page.mouse.down(); for (let i = 1; i <= 8; i++) await page.mouse.move(x + (dx * i) / 8, y + (dy * i) / 8); await page.mouse.up(); await page.waitForTimeout(500) }
assert.ok(at(first)[1] < box.y + box.height, 'l’image est visible à l’écran')
await drag(at(first), 90, -60)
const moved = await image()
assert.ok(Math.abs(moved.x - first.x - 90 / scale) < 3 && Math.abs(moved.y - first.y + 60 / scale) < 3, 'l’image suit le doigt')
// La poignée ronde au-dessus de l'image : on la tire sur le côté, l'image passe en portrait.
const handle = (e) => {
  const above = 12 + e.y * scale - 36, below = 12 + (e.y + e.h) * scale + 36
  return [at(e)[0], box.y + (above > 80 ? above : below < box.height - 30 ? below : 110)]
}
const turnDrag = async (e) => {
  const [hx, hy] = handle(e), [cx, cy] = at(e), r = cy - hy // négatif : poignée sous l’image
  await page.mouse.move(hx, hy); await page.mouse.down()
  for (let i = 1; i <= 8; i++) await page.mouse.move(cx + r * Math.sin((i / 8) * Math.PI / 2), cy - r * Math.cos((i / 8) * Math.PI / 2))
  await page.mouse.up(); await page.waitForTimeout(500)
}
await turnDrag(moved)
let now = await image()
assert.deepEqual([Math.round(now.w), Math.round(now.h), now.rotate], [Math.round(first.h), Math.round(first.w), 90], 'la poignée tourne l’image')
if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/image.png` })
await page.getByRole('button', { name: 'Fermer', exact: true }).click()
await page.waitForTimeout(300)
assert.equal(await page.getByRole('button', { name: 'Stylo', exact: true }).getAttribute('aria-pressed'), 'true', 'le stylo revient')

// Après détection du S Pen, un toucher du doigt reprend l'image, que l'on glisse ensuite.
const cdp = await context.newCDPSession(page)
const pen = (type, x, y, buttons) => cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, pointerType: 'pen', force: 0.6 })
await pen('mousePressed', left + 20, top + 20, 1); await pen('mouseMoved', left + 60, top + 30, 1); await pen('mouseReleased', left + 60, top + 30, 0)
await page.waitForTimeout(900)
now = await image()
const [x, y] = at(now)
const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points })
// Un toucher bref ne prend pas l'image.
await touch('touchStart', [{ x, y, id: 1 }]); await touch('touchEnd', [])
await page.waitForTimeout(500)
assert.equal(await chosen.count(), 0)
// Appui long, puis on glisse sans relever le doigt.
await touch('touchStart', [{ x, y, id: 2 }])
await page.waitForTimeout(700)
for (let i = 1; i <= 8; i++) await touch('touchMove', [{ x: x - i * 10, y, id: 2 }])
await touch('touchEnd', [])
await page.waitForTimeout(500)
const dragged = await image()
assert.ok(Math.abs(dragged.x - now.x + 80 / scale) < 4, 'appui long puis glissement : l’image suit')
await chosen.waitFor()
// Deux doigts qui tournent d'un quart de tour sur l'image.
const [cx, cy] = at(dragged)
const pair = (t) => [{ x: cx - 40 * Math.cos(t), y: cy - 40 * Math.sin(t), id: 3 }, { x: cx + 40 * Math.cos(t), y: cy + 40 * Math.sin(t), id: 4 }]
await touch('touchStart', [pair(0)[0]]); await touch('touchStart', pair(0))
for (let i = 1; i <= 8; i++) await touch('touchMove', pair((-i / 8) * Math.PI / 2))
await touch('touchEnd', [])
await page.waitForTimeout(600)
const after = await image()
assert.equal(after.rotate, (dragged.rotate + 270) % 360, 'deux doigts tournent l’image')
assert.deepEqual([Math.round(after.w), Math.round(after.h)], [Math.round(dragged.h), Math.round(dragged.w)])
assert.equal(after.count, 2, 'seulement l’image et le trait du stylet')
// Un petit geste se voit tout de suite : l'image s'incline, puis se recale droit.
const tiltBy = async (degrees) => {
  const e = await image(), [mx, my] = at(e)
  const two = (t) => [{ x: mx - 40 * Math.cos(t), y: my - 40 * Math.sin(t), id: 5 }, { x: mx + 40 * Math.cos(t), y: my + 40 * Math.sin(t), id: 6 }]
  await touch('touchStart', [two(0)[0]]); await touch('touchStart', two(0))
  for (let i = 1; i <= 6; i++) await touch('touchMove', two((i / 6) * degrees * Math.PI / 180))
  await touch('touchEnd', [])
  await page.waitForTimeout(700)
  return image()
}
assert.ok(Math.abs((await tiltBy(25)).tilt - 25) < 2, 'un quart de geste incline l’image')
if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/incline.png` })
assert.equal((await tiltBy(-22)).tilt, undefined, 'près de la verticale elle se cale')

// Au stylet, sur la page 2 : la poignée dépasse sur la page 1, et doit quand même tourner l'image.
await page.getByRole('button', { name: 'Fermer', exact: true }).click()
await page.getByRole('button', { name: 'Page suivante' }).click()
await page.waitForTimeout(500)
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.wheel(0, -200); await page.waitForTimeout(500)
assert.equal(await page.getByTestId('pageno').textContent(), 'Page 2 / 2')
await page.getByTestId('image-input').setInputFiles({ name: 'croquis.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
await chosen.waitFor()
await page.waitForTimeout(800)
const second = () => page.evaluate(() => new Promise((ok) => {
  const open = indexedDB.open('civil-notes-ai')
  open.onsuccess = () => { const q = open.result.transaction('pages').objectStore('pages').getAll(); q.onsuccess = () => ok(q.result.find((p) => p.pdf?.index === 1).elements.find((e) => e.type === 'image')) }
}))
const e = await second()
assert.ok(Math.abs(e.y) < 2, 'image en haut de la page 2')
const ix = left + (e.x + e.w / 2) * scale, iy = box.y + 212 + (e.h / 2) * scale, hy = box.y + 212 - 36
await pen('mousePressed', ix, hy, 1)
for (let i = 1; i <= 8; i++) await pen('mouseMoved', ix + Math.sin((i / 8) * 0.5) * (iy - hy), iy - Math.cos((i / 8) * 0.5) * (iy - hy), 1)
await pen('mouseReleased', ix + Math.sin(0.5) * (iy - hy), iy - Math.cos(0.5) * (iy - hy), 0)
await page.waitForTimeout(700)
const spun = await second()
assert.ok(spun.tilt > 22 && spun.tilt < 36, `la poignée tourne au stylet (${spun.tilt})`)
assert.equal(await page.getByTestId('pageno').textContent(), 'Page 2 / 2')
await page.getByRole('button', { name: 'Fermer', exact: true }).click()

// Une image ouverte avec « Importer » est le fond de sa page : l'appui long la décolle et la déplace.
await page.getByTestId('office-input').setInputFiles({ name: 'plan.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
await page.getByRole('dialog', { name: 'Importer des documents' }).getByRole('button', { name: /^Importer \(/ }).click()
await page.getByText('plan.png importé', { exact: false }).waitFor()
await page.waitForTimeout(1200)
const plan = () => page.evaluate(() => new Promise((ok) => {
  const open = indexedDB.open('civil-notes-ai')
  open.onsuccess = () => { const q = open.result.transaction('pages').objectStore('pages').getAll(); q.onsuccess = () => { const p = q.result.find((p) => p.title?.startsWith('plan') || p.bg?.name === 'plan.png' || p.elements.some((e) => e.type === 'image' && e.w > 500)); ok(p && { bg: !!p.bg, image: p.elements.find((e) => e.type === 'image') }) } }
}))
assert.equal((await plan()).bg, true)
const area = await page.getByTestId('canvas').boundingBox()
const px = area.x + area.width / 2, py = area.y + 180
await touch('touchStart', [{ x: px, y: py, id: 7 }])
await page.waitForTimeout(800)
for (let i = 1; i <= 8; i++) await touch('touchMove', [{ x: px + i * 10, y: py + i * 8, id: 7 }])
await touch('touchEnd', [])
await page.waitForTimeout(800)
await chosen.waitFor()
const lifted = await plan()
assert.equal(lifted.bg, false, 'le fond est devenu une image que l’on tient')
assert.ok(lifted.image.x > lifted.image.w * 0.1, 'et elle a suivi le doigt')
if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/fond.png` })
assert.deepEqual(errors, [])
console.log('E2E image : OK')
await browser.close()
server.close()
