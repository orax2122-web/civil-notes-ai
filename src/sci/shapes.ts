/** Formulaire de géométrie : un dessin et les formules de chaque figure usuelle. */
export interface Shape { id: string; name: string; family: 'plane' | 'solid'; drawing: string; formulas: string[] }

// Petits éléments de dessin, dans un cadre de 200 × 140.
const poly = (points: string) => `<polygon points="${points}" fill="#dbeafe" stroke="#1f4e8c" stroke-width="2"/>`
const path = (d: string, fill = '#dbeafe') => `<path d="${d}" fill="${fill}" stroke="#1f4e8c" stroke-width="2"/>`
const line = (x1: number, y1: number, x2: number, y2: number, dashed = true) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#1f4e8c" stroke-width="1.5"${dashed ? ' stroke-dasharray="5 4"' : ''}/>`
const ellipse = (cx: number, cy: number, rx: number, ry: number, fill = 'none') => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}" stroke="#1f4e8c" stroke-width="2"/>`
const dot = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="2.5" fill="#1f4e8c"/>`
const t = (x: number, y: number, label: string) => `<text x="${x}" y="${y}" font-size="14" font-style="italic" text-anchor="middle" fill="#111827">${label}</text>`
const square = (x: number, y: number) => `<path d="M${x} ${y - 9}h9v9" fill="none" stroke="#1f4e8c" stroke-width="1"/>`

const s = (family: Shape['family']) => (id: string, name: string, drawing: string, formulas: string[]): Shape => ({ id, name, family, drawing, formulas })
const p = s('plane'), v = s('solid')

export const SHAPES: Shape[] = [
  p('square', 'Carré', poly('55,20 145,20 145,110 55,110') + line(55, 110, 145, 20) + t(100, 128, 'a') + t(108, 60, 'd'),
    ['Aire A = a²', 'Périmètre P = 4a', 'Diagonale d = a√2']),
  p('rectangle', 'Rectangle', poly('30,30 170,30 170,105 30,105') + line(30, 105, 170, 30) + t(100, 124, 'b') + t(18, 72, 'h') + t(108, 62, 'd'),
    ['A = b·h', 'P = 2(b + h)', 'd = √(b² + h²)', 'Ix (centre) = b·h³/12', 'Ix (base) = b·h³/3']),
  p('triangle', 'Triangle quelconque', poly('25,110 175,110 125,22') + line(125, 22, 125, 110) + square(125, 110) + t(100, 128, 'b') + t(114, 80, 'h') + t(66, 62, 'c') + t(163, 66, 'a'),
    ['A = b·h/2', 'A = ½·a·b·sin C', 'Héron : A = √(p(p−a)(p−b)(p−c)), p = (a+b+c)/2', 'Centre de gravité à h/3 de la base', 'Ix (centre) = b·h³/36']),
  p('right', 'Triangle rectangle', poly('45,110 165,110 45,25') + square(45, 110) + t(105, 128, 'b') + t(32, 72, 'a') + t(112, 60, 'c') + t(140, 106, 'α'),
    ['Pythagore : c² = a² + b²', 'A = a·b/2', 'sin α = a/c ; cos α = b/c ; tan α = a/b']),
  p('equilateral', 'Triangle équilatéral', poly('45,112 155,112 100,17') + line(100, 17, 100, 112) + square(100, 112) + t(100, 130, 'a') + t(110, 80, 'h'),
    ['h = a√3/2', 'A = a²√3/4', 'P = 3a']),
  p('parallelogram', 'Parallélogramme', poly('25,108 140,108 175,32 60,32') + line(60, 32, 60, 108) + square(60, 108) + t(82, 126, 'b') + t(70, 74, 'h') + t(168, 76, 'a'),
    ['A = b·h', 'P = 2(a + b)']),
  p('rhombus', 'Losange', poly('100,15 180,70 100,125 20,70') + line(20, 70, 180, 70) + line(100, 15, 100, 125) + t(130, 66, 'D') + t(110, 100, 'd') + t(148, 38, 'a'),
    ['A = D·d/2', 'P = 4a', '4a² = D² + d²']),
  p('trapezoid', 'Trapèze', poly('20,108 180,108 140,32 60,32') + line(60, 32, 60, 108) + square(60, 108) + t(105, 126, 'B') + t(100, 24, 'b') + t(70, 74, 'h'),
    ['A = (B + b)·h/2', 'Centre de gravité depuis B : h(B + 2b)/(3(B + b))']),
  p('polygon', 'Polygone régulier (n côtés)', poly('100,12 155,42 155,100 100,130 45,100 45,42') + dot(100, 71) + line(100, 71, 155, 42) + t(122, 52, 'R') + t(168, 76, 'a'),
    ['P = n·a', 'A = n·a² / (4·tan(180°/n))', 'R = a / (2·sin(180°/n))', 'Angle intérieur = (n − 2)·180°/n']),
  p('circle', 'Cercle et disque', ellipse(100, 70, 55, 55, '#dbeafe') + dot(100, 70) + line(100, 70, 155, 70, false) + t(127, 63, 'r'),
    ['A = π·r² = π·d²/4', 'Circonférence C = 2π·r', 'Ix = π·r⁴/4 ; J = π·r⁴/2']),
  p('semicircle', 'Demi-disque', path('M35 105 A65 65 0 0 1 165 105 Z') + dot(100, 77) + line(100, 77, 100, 105) + line(100, 105, 146, 59, false) + t(112, 96, 'yG') + t(137, 82, 'r'),
    ['A = π·r²/2', 'yG = 4r/(3π)', 'Ix (diamètre) = π·r⁴/8', 'Ix (centre de gravité) ≈ 0,1098·r⁴']),
  p('sector', 'Secteur circulaire', path('M60 115 L170 115 A110 110 0 0 0 137.8 37.2 Z') + t(115, 130, 'r') + t(97, 103, 'θ') + t(172, 66, 'L'),
    ['L = r·θ (θ en radians)', 'A = r²·θ/2', 'θ (rad) = θ° × π/180']),
  p('segment', 'Segment circulaire', ellipse(100, 75, 60, 60) + path('M48 45 A60 60 0 0 1 152 45 Z') + dot(100, 75) + line(100, 75, 48, 45) + line(100, 75, 152, 45) + line(100, 15, 100, 45) + t(100, 58, 'c') + t(110, 34, 'f') + t(68, 72, 'r') + t(100, 96, 'θ'),
    ['A = r²·(θ − sin θ)/2 (θ en radians)', 'Corde c = 2r·sin(θ/2)', 'Flèche f = r·(1 − cos(θ/2))']),
  p('annulus', 'Couronne circulaire', path('M100 12a58 58 0 1 0 .1 0Z M100 40a30 30 0 1 1 -.1 0Z') + dot(100, 70) + line(100, 70, 158, 70, false) + line(100, 70, 100, 40, false) + t(145, 64, 'R') + t(92, 56, 'r'),
    ['A = π·(R² − r²)', 'Ix = π·(R⁴ − r⁴)/4', 'J = π·(R⁴ − r⁴)/2']),
  p('ellipse', 'Ellipse', ellipse(100, 70, 75, 45, '#dbeafe') + dot(100, 70) + line(100, 70, 175, 70, false) + line(100, 70, 100, 25, false) + t(138, 63, 'a') + t(90, 50, 'b'),
    ['A = π·a·b', 'P ≈ π·[3(a+b) − √((3a+b)(a+3b))]', 'Ix = π·a·b³/4']),

  v('cube', 'Cube', poly('50,45 120,45 120,115 50,115') + poly('50,45 80,20 150,20 120,45') + poly('120,45 150,20 150,90 120,115') + t(85, 132, 'a'),
    ['Volume V = a³', 'Surface S = 6a²', 'Diagonale d = a√3']),
  v('box', 'Pavé droit', poly('25,55 135,55 135,110 25,110') + poly('25,55 60,28 170,28 135,55') + poly('135,55 170,28 170,83 135,110') + t(80, 127, 'a') + t(163, 108, 'b') + t(14, 86, 'c'),
    ['V = a·b·c', 'S = 2(ab + bc + ca)', 'd = √(a² + b² + c²)']),
  v('prism', 'Prisme droit', poly('30,112 90,112 60,62') + poly('60,62 140,22 170,72 90,112') + line(30, 112, 110, 72) + line(110, 72, 170, 72) + line(110, 72, 140, 22) + t(140, 104, 'h') + t(60, 105, 'B'),
    ['V = B·h (B : aire de base)', 'Surface latérale = P·h (P : périmètre de base)', 'S = P·h + 2B']),
  v('cylinder', 'Cylindre', path('M55 30 V110 A45 14 0 0 0 145 110 V30') + ellipse(100, 30, 45, 14, '#bfdbfe') + line(100, 30, 145, 30, false) + t(122, 27, 'r') + t(158, 75, 'h'),
    ['V = π·r²·h', 'Surface latérale = 2π·r·h', 'S = 2π·r·(r + h)']),
  v('tube', 'Cylindre creux (tube)', path('M45 32 V108 A55 16 0 0 0 155 108 V32') + ellipse(100, 32, 55, 16, '#bfdbfe') + ellipse(100, 32, 30, 8, '#fff') + line(100, 32, 155, 32, false) + line(100, 32, 70, 32, false) + t(143, 29, 'R') + t(84, 29, 'r') + t(168, 75, 'h'),
    ['V = π·(R² − r²)·h', 'Surface latérale ext. + int. = 2π·h·(R + r)']),
  v('cone', 'Cône', path('M50 112 L100 15 L150 112 A50 14 0 0 1 50 112Z') + line(50, 112, 150, 112) + line(100, 15, 100, 112) + t(110, 75, 'h') + t(125, 109, 'r') + t(140, 62, 'g'),
    ['V = π·r²·h/3', 'Génératrice g = √(r² + h²)', 'Surface latérale = π·r·g', 'S = π·r·(r + g)']),
  v('frustum', 'Tronc de cône', path('M40 112 L68 35 H132 L160 112 A60 14 0 0 1 40 112Z') + ellipse(100, 35, 32, 9, '#bfdbfe') + line(100, 35, 100, 112) + line(100, 35, 132, 35, false) + line(100, 112, 160, 112) + t(116, 31, 'r') + t(132, 108, 'R') + t(90, 76, 'h') + t(160, 72, 'g'),
    ['V = π·h·(R² + R·r + r²)/3', 'g = √(h² + (R − r)²)', 'Surface latérale = π·(R + r)·g']),
  v('pyramid', 'Pyramide', poly('35,100 125,120 100,15') + poly('125,120 170,82 100,15') + line(35, 100, 80, 68) + line(80, 68, 170, 82) + line(80, 68, 100, 15) + line(100, 15, 102, 94) + t(112, 70, 'h') + t(75, 100, 'B'),
    ['V = B·h/3 (B : aire de base)']),
  v('truncatedPyramid', 'Tronc de pyramide', poly('30,105 130,120 112,45 62,38') + poly('130,120 172,88 138,28 112,45') + poly('62,38 112,45 138,28 90,22') + line(100, 36, 100, 100) + t(110, 75, 'h') + t(65, 95, 'B₁') + t(100, 36, 'B₂'),
    ['V = h·(B₁ + B₂ + √(B₁·B₂))/3']),
  v('sphere', 'Sphère', ellipse(100, 70, 58, 58, '#dbeafe') + ellipse(100, 70, 58, 17) + dot(100, 70) + line(100, 70, 158, 70, false) + t(130, 64, 'r'),
    ['V = 4π·r³/3', 'S = 4π·r²']),
  v('cap', 'Calotte sphérique', ellipse(100, 82, 55, 55) + path('M52 55 A55 55 0 0 1 148 55 A48 11 0 0 1 52 55Z') + dot(100, 82) + line(100, 27, 100, 55) + line(100, 82, 148, 55) + t(110, 45, 'h') + t(128, 82, 'r'),
    ['V = π·h²·(3r − h)/3', 'Surface courbe = 2π·r·h']),
  v('torus', 'Tore', ellipse(100, 70, 80, 45, '#dbeafe') + ellipse(100, 68, 32, 13, '#fff') + dot(100, 68) + line(100, 68, 156, 68) + ellipse(156, 70, 24, 24) + t(128, 62, 'R') + t(166, 66, 'r'),
    ['V = 2π²·R·r²', 'S = 4π²·R·r']),
]

export const svgOf = (shape: Shape, width = 200) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 140" width="${width}" height="${width * 0.7}" font-family="system-ui, sans-serif">${shape.drawing}</svg>`
