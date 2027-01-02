import { describe, expect, it } from 'vitest'
import { DEFAULT_PAPER, MM, newPage, type Element, type Page } from '../src/model'
import { spinImage, orientDocument, orientationOf, setOrientation, turnPage } from '../src/orient'

const ink: Element = { id: 'a', type: 'stroke', tool: 'ball', color: '#000', size: 2, pts: [[10, 20, 0.5], [110, 220, 0.5]] }
const doc: Page = { ...newPage('n', DEFAULT_PAPER), pdf: { asset: 'x', index: 0, text: '' }, elements: [ink] }
const W = DEFAULT_PAPER.width * MM, H = DEFAULT_PAPER.height * MM
const pts = (p: Page) => (p.elements[0] as Extract<Element, { type: 'stroke' }>).pts.flat()

describe('portrait et paysage', () => {
  it('ajuste le document à la feuille et revient exactement à la page d’avant', () => {
    const wide = setOrientation(doc, 'paysage')
    expect(orientationOf(wide)).toBe('paysage')
    expect(wide.frame!.h).toBeCloseTo(W)
    expect(wide.frame!.w / wide.frame!.h).toBeCloseTo(W / H)
    // Le trait reste au même endroit du document.
    expect((pts(wide)[0] - wide.frame!.x) / wide.frame!.w).toBeCloseTo(10 / W)
    const back = setOrientation(wide, 'portrait')
    expect(back.frame!.w).toBeCloseTo(W)
    expect(back.frame!.x).toBeCloseTo(0)
    pts(back).forEach((v, i) => expect(v).toBeCloseTo(pts(doc)[i]))
    expect(setOrientation(doc, 'portrait')).toBe(doc)
  })
  it('tourne la page et ses annotations, quatre quarts de tour ne changent rien', () => {
    const once = turnPage(doc)
    expect(once.frame).toMatchObject({ turn: 90, w: H, h: W })
    expect(pts(once)[0]).toBeCloseTo(H - 20)
    expect(pts(once)[1]).toBeCloseTo(10)
    const full = turnPage(turnPage(turnPage(once)))
    expect(full.frame!.turn).toBe(0)
    expect(full.frame!.x).toBeCloseTo(0)
    pts(full).forEach((v, i) => expect(v).toBeCloseTo(pts(doc)[i]))
  })
  it('tourne la page du document pour la mettre en paysage, puis la remet', () => {
    const wide = orientDocument(doc, 'paysage')
    expect(wide.frame).toMatchObject({ turn: 90, x: 0, y: 0, w: H, h: W })
    const back = orientDocument(wide, 'portrait')
    expect(back.frame!.turn).toBe(0)
    pts(back).forEach((v, i) => expect(v).toBeCloseTo(pts(doc)[i]))
    // Une page mise en paysage avec des marges (version 0.58) est tournée à son tour.
    const old = orientDocument(setOrientation(doc, 'paysage'), 'paysage')
    expect(old.frame!.turn).toBe(90)
    expect(old.frame!.w).toBeCloseTo(H)
    pts(old).forEach((v, i) => expect(v).toBeCloseTo(pts(wide)[i]))
  })
  it('tourne une image librement et la cale près d’un angle droit', () => {
    const img = { id: 'i', type: 'image' as const, color: '', size: 0, asset: 'a', x: 100, y: 10, w: 400, h: 100, rotate: 0 as const, crop: { l: 0.1, t: 0, r: 0, b: 0 }, brightness: 1 }
    expect(spinImage(img, 20)).toMatchObject({ tilt: 20, w: 400, rotate: 0 })
    const up = spinImage(img, 86)
    expect(up).toMatchObject({ w: 100, h: 400, x: 250, y: -140, rotate: 90, crop: { t: 0.1 } })
    expect(up.tilt).toBeUndefined()
    expect(spinImage(spinImage(img, 30), -27).tilt).toBeUndefined()
    expect(spinImage(img, -100)).toMatchObject({ rotate: 270, tilt: -10 })
  })
})
