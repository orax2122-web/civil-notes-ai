import { describe, expect, it } from 'vitest'
import { lassoSelect, recognize, rulerLocal, rulerWorld, type XY } from '../src/geometry'
import { mergeLibrary, newPage, parseBackup, search, type Library } from '../src/model'

const path = (corners: XY[]): XY[] => corners.slice(1).flatMap((b, i) => {
  const a = corners[i]
  return Array.from({ length: 30 }, (_, k) => [a[0] + ((b[0] - a[0]) * k) / 30, a[1] + ((b[1] - a[1]) * k) / 30] as XY)
}).concat([corners[corners.length - 1]])

describe('reconnaissance de formes', () => {
  it('droite', () => expect(recognize(path([[0, 0], [200, 90]]))?.kind).toBe('line'))
  it('rectangle', () => expect(recognize(path([[0, 0], [200, 0], [200, 100], [0, 100], [0, 0]]))?.kind).toBe('rect'))
  it('triangle', () => expect(recognize(path([[0, 0], [200, 0], [100, 150], [0, 0]]))?.kind).toBe('polygon'))
  it('cercle', () => expect(recognize(Array.from({ length: 80 }, (_, i) => [100 * Math.cos(i / 12.6), 100 * Math.sin(i / 12.6)] as XY))?.kind).toBe('ellipse'))
  it("laisse l'écriture intacte", () => expect(recognize(path([[0, 0], [20, 60], [40, 5], [60, 60], [80, 0]]))).toBeNull())
})

describe('outils', () => {
  it('lasso', () => {
    const els = [{ id: 'a', type: 'shape' as const, kind: 'line' as const, color: '#000', size: 1, pts: [[10, 10], [20, 20]] as XY[] }]
    expect(lassoSelect(els, [[0, 0], [30, 0], [30, 30], [0, 30]])).toEqual(['a'])
    expect(lassoSelect(els, [[50, 50], [60, 50], [60, 60]])).toEqual([])
  })
  it('repère de la règle réversible', () => {
    const r = { x: 50, y: 70, angle: 0.6 }
    const [x, y] = rulerWorld(r, ...rulerLocal(r, [123, 45]))
    expect(x).toBeCloseTo(123); expect(y).toBeCloseTo(45)
  })
})

describe('sauvegarde et recherche', () => {
  const page = { ...newPage('n'), updatedAt: 1, title: 'Résistance des matériaux' }
  const lib: Library = { folders: [], pages: [page], notebooks: [{ id: 'n', name: 'Statique', folderId: null, favorite: false, pageIds: [page.id], updatedAt: 1 }] }
  it('recherche sans accents', () => expect(search(lib, 'resistance')).toHaveLength(1))
  it("l'import ne supprime rien et garde le plus récent", () => {
    const other = { ...newPage('n'), updatedAt: 2 }
    const incoming: Library = { folders: [], pages: [{ ...page, title: 'ancien', updatedAt: 0 }, other], notebooks: [{ ...lib.notebooks[0], pageIds: [other.id], updatedAt: 9 }] }
    const m = mergeLibrary(lib, incoming)
    expect(m.pages.map((p) => p.title)).toContain('Résistance des matériaux')
    expect([...m.notebooks[0].pageIds].sort()).toEqual([page.id, other.id].sort())
  })
  it('refuse un fichier étranger', () => expect(() => parseBackup('{"a":1}')).toThrow())
})

import { grab, protractor, snapper, square, turn, RADIUS, SQUARE } from '../src/instruments'

describe('équerre et rapporteur', () => {
  const pose = () => ({ x: 100, y: 500, angle: 0 })
  it('guide le trait le long des trois côtés de l’équerre', () => {
    const t = square(pose())
    expect(snapper(t, [200, 505], 1)!([250, 512])[1]).toBeCloseTo(501)
    expect(snapper(t, [96, 400], 1)!([90, 350])[0]).toBeCloseTo(99)
    const q = snapper(t, [100 + SQUARE / 2, 500 - SQUARE / 2], 0)!([100 + SQUARE / 4 + 9, 500 - (3 * SQUARE) / 4 + 9])
    expect((q[0] - 100) + (500 - q[1])).toBeCloseTo(SQUARE)
    expect(snapper(t, [700, 100], 1)).toBeUndefined()
    expect(grab(t, [130, 470])).toEqual({ rotate: false })
  })
  it('trace un arc et une base avec le rapporteur, et le tourne', () => {
    const t = protractor(pose())
    const [x, y] = snapper(t, [100, 500 - RADIUS - 4], 0)!([180, 320])
    expect(Math.hypot(x - 100, y - 500)).toBeCloseTo(RADIUS)
    expect(snapper(t, [200, 504], 0)!([260, 530])[1]).toBeCloseTo(500)
    turn(t, [200, 500])
    expect(t.pose.angle).toBeCloseTo(Math.PI / 2)
  })
})

import { cutStroke } from '../src/geometry'

describe('gomme partielle', () => {
  const stroke = { id: 's', type: 'stroke' as const, tool: 'ball' as const, color: '#000', size: 2, pts: [[0, 0, 0.5], [200, 0, 0.5]] as [number, number, number][] }
  it('coupe un trait en deux sans toucher au reste', () => {
    const [left, right, ...rest] = cutStroke(stroke, [100, 0], 10) as (typeof stroke)[]
    expect(rest).toHaveLength(0)
    expect(left.id).toBe('s'); expect(right.id).not.toBe('s')
    expect(left.pts[0][0]).toBe(0); expect(left.pts.at(-1)![0]).toBeLessThan(90); expect(left.pts.at(-1)![0]).toBeGreaterThan(84)
    expect(right.pts[0][0]).toBeGreaterThan(110); expect(right.pts.at(-1)![0]).toBe(200)
  })
  it('raccourcit une extrémité, efface un petit trait, ignore un trait éloigné', () => {
    expect(cutStroke(stroke, [0, 0], 10)).toHaveLength(1)
    expect(cutStroke(stroke, [100, 0], 300)).toEqual([])
    expect(cutStroke(stroke, [100, 50], 10)).toBeNull()
  })
})

import { changedArea, elementBox } from '../src/paint'

describe('redessin partiel', () => {
  const s = (id: string, x: number) => ({ id, type: 'stroke' as const, tool: 'ball' as const, color: '#000', size: 2, pts: [[x, 10, 0.5], [x + 20, 30, 0.5]] as [number, number, number][] })
  const a = s('a', 0), b = s('b', 100), c = s('c', 300)
  it('ne refait que la zone des traits ajoutés ou retirés', () => {
    expect(changedArea([a, b], [a, b])).toBe('none')
    expect(changedArea([a, b], [a, b, c])).toEqual(elementBox(c))
    expect(changedArea([a, b, c], [a, c])).toEqual(elementBox(b))
    expect(changedArea([a, b], [b, a])).toBe('all')
  })
})

import { folderLabel, programFolders } from '../src/program'

describe('dossiers du programme', () => {
  const folders = programFolders()
  it('donne à chaque cours ses trois dossiers, sans doublon', () => {
    expect(new Set(folders.map((f) => f.id)).size).toBe(folders.length)
    expect(folders.filter((f) => f.name === 'Devoirs')).toHaveLength(50)
    expect(folders.every((f) => !f.parentId || folders.some((p) => p.id === f.parentId))).toBe(true)
    expect(folderLabel(folders, folders.find((f) => f.name === 'Devoirs')!)).toBe('FRAN1500 · Devoirs')
  })
})
