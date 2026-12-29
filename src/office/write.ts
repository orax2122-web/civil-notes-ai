/**
 * Fichiers Word, PowerPoint et Excel à partir des pages d'un cahier. Chaque page y est une image fidèle :
 * l'écriture ne devient ni du texte ni des formules modifiables.
 */
import JSZip from 'jszip'

export interface PageImage { jpeg: ArrayBuffer | Uint8Array; widthMm: number; heightMm: number; texts: string[] }

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const esc = (s: string) => s.replace(/[^\t\n\r\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const emu = (mm: number) => Math.round(mm * 36000)
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main'
const PKG = 'http://schemas.openxmlformats.org/package/2006'
const rels = (list: [string, string, string][]) => `${HEAD}<Relationships xmlns="${PKG}/relationships">${list.map(([id, type, target]) => `<Relationship Id="${id}" Type="${R}/${type}" Target="${target}"/>`).join('')}</Relationships>`
const types = (parts: [string, string][]) => `${HEAD}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpeg" ContentType="image/jpeg"/>${parts.map(([name, type]) => `<Override PartName="/${name}" ContentType="application/vnd.openxmlformats-${type}+xml"/>`).join('')}</Types>`
const root = (target: string) => rels([['rId1', 'officeDocument', target]])
const pack = (files: Record<string, string | ArrayBuffer | Uint8Array>) => {
  const zip = new JSZip()
  for (const [name, data] of Object.entries(files)) zip.file(name, data)
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
}
const picture = (ns: string, id: number, x: number, y: number, cx: number, cy: number, rid = 'rId1') =>
  `<${ns}:pic><${ns}:nvPicPr><${ns}:cNvPr id="${id}" name="Page ${id}"/><${ns}:cNvPicPr/>${ns === 'p' ? '<p:nvPr/>' : ''}</${ns}:nvPicPr><${ns}:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></${ns}:blipFill><${ns}:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></${ns}:spPr></${ns}:pic>`

/** Une page du cahier par page Word, au même format de papier. */
export function toDocx(pages: PageImage[]) {
  const twip = (mm: number) => Math.round(mm * 56.6929)
  const section = (p: PageImage) => `<w:sectPr><w:pgSz w:w="${twip(p.widthMm)}" w:h="${twip(p.heightMm)}"${p.widthMm > p.heightMm ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="0" w:right="0" w:bottom="0" w:left="0" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>`
  const body = pages.map((p, i) => {
    // Un peu plus petite que la feuille : sinon Word ajoute une page blanche.
    const cx = emu(p.widthMm * 0.99), cy = emu(p.heightMm * 0.99)
    return `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/>${i < pages.length - 1 ? section(p) : ''}</w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${i + 1}" name="Page ${i + 1}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">${picture('pic', i + 1, 0, 0, cx, cy, `rId${i + 1}`)}</a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`
  }).join('')
  return pack({
    '[Content_Types].xml': types([['word/document.xml', 'officedocument.wordprocessingml.document.main']]),
    '_rels/.rels': root('word/document.xml'),
    'word/document.xml': `${HEAD}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="${R}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="${A}" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${body}${section(pages[pages.length - 1])}</w:body></w:document>`,
    'word/_rels/document.xml.rels': rels(pages.map((_, i) => [`rId${i + 1}`, 'image', `media/page${i + 1}.jpeg`])),
    ...Object.fromEntries(pages.map((p, i) => [`word/media/page${i + 1}.jpeg`, p.jpeg])),
  })
}

const TREE = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>'
const P = `xmlns:a="${A}" xmlns:r="${R}" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"`
const solid = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'
const THEME = `${HEAD}<a:theme xmlns:a="${A}" name="Civil Notes"><a:themeElements><a:clrScheme name="c">${[['dk1', '000000'], ['lt1', 'FFFFFF'], ['dk2', '10243A'], ['lt2', 'EEF2F6'], ['accent1', '1763A6'], ['accent2', '0D7D70'], ['accent3', 'B8336A'], ['accent4', '7A5CC4'], ['accent5', '4D7C0F'], ['accent6', '9A7408'], ['hlink', '1763A6'], ['folHlink', '7A5CC4']].map(([n, v]) => `<a:${n}><a:srgbClr val="${v}"/></a:${n}>`).join('')}</a:clrScheme><a:fontScheme name="f"><a:majorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="m"><a:fillStyleLst>${solid.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${`<a:ln w="9525">${solid}</a:ln>`.repeat(3)}</a:lnStyleLst><a:effectStyleLst>${'<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${solid.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`

/** Une diapositive par page ; la première donne le format de la présentation. */
export function toPptx(pages: PageImage[]) {
  const W = emu(pages[0].widthMm), H = emu(pages[0].heightMm)
  const kind = (k: string) => `officedocument.presentationml.${k}`
  const files: Record<string, string | ArrayBuffer | Uint8Array> = {
    '[Content_Types].xml': types([['ppt/presentation.xml', kind('presentation.main')], ['ppt/slideMasters/slideMaster1.xml', kind('slideMaster')], ['ppt/slideLayouts/slideLayout1.xml', kind('slideLayout')], ['ppt/theme/theme1.xml', 'officedocument.theme'],
      ...pages.map((_, i): [string, string] => [`ppt/slides/slide${i + 1}.xml`, kind('slide')])]),
    '_rels/.rels': root('ppt/presentation.xml'),
    'ppt/presentation.xml': `${HEAD}<p:presentation ${P}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${pages.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 3}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${W}" cy="${H}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,
    'ppt/_rels/presentation.xml.rels': rels([['rId1', 'slideMaster', 'slideMasters/slideMaster1.xml'], ['rId2', 'theme', 'theme/theme1.xml'], ...pages.map((_, i): [string, string, string] => [`rId${i + 3}`, 'slide', `slides/slide${i + 1}.xml`])]),
    'ppt/slideMasters/slideMaster1.xml': `${HEAD}<p:sldMaster ${P}><p:cSld><p:spTree>${TREE}</p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`,
    'ppt/slideMasters/_rels/slideMaster1.xml.rels': rels([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ['rId2', 'theme', '../theme/theme1.xml']]),
    'ppt/slideLayouts/slideLayout1.xml': `${HEAD}<p:sldLayout ${P} type="blank"><p:cSld name="Vide"><p:spTree>${TREE}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`,
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels': rels([['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml']]),
    'ppt/theme/theme1.xml': THEME,
  }
  pages.forEach((p, i) => {
    const k = Math.min(W / emu(p.widthMm), H / emu(p.heightMm)), cx = Math.round(emu(p.widthMm) * k), cy = Math.round(emu(p.heightMm) * k)
    files[`ppt/slides/slide${i + 1}.xml`] = `${HEAD}<p:sld ${P}><p:cSld><p:spTree>${TREE}${picture('p', 2, Math.round((W - cx) / 2), Math.round((H - cy) / 2), cx, cy, 'rId2')}</p:spTree></p:cSld></p:sld>`
    files[`ppt/slides/_rels/slide${i + 1}.xml.rels`] = rels([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ['rId2', 'image', `../media/page${i + 1}.jpeg`]])
    files[`ppt/media/page${i + 1}.jpeg`] = p.jpeg
  })
  return pack(files)
}

/** Une feuille par page, avec son image ; le texte tapé est recopié dans une feuille « Texte tapé ». */
export function toXlsx(pages: PageImage[]) {
  const S = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
  const rows = pages.flatMap((p, i) => p.texts.map((t) => [i + 1, t] as const))
  const names = [...pages.map((_, i) => `Page ${i + 1}`), ...(rows.length ? ['Texte tapé'] : [])]
  const kind = (k: string) => `officedocument.spreadsheetml.${k}`
  const files: Record<string, string | ArrayBuffer | Uint8Array> = {
    '[Content_Types].xml': types([['xl/workbook.xml', kind('sheet.main')], ...names.map((_, i): [string, string] => [`xl/worksheets/sheet${i + 1}.xml`, kind('worksheet')]), ...pages.map((_, i): [string, string] => [`xl/drawings/drawing${i + 1}.xml`, 'officedocument.drawing'])]),
    '_rels/.rels': root('xl/workbook.xml'),
    'xl/workbook.xml': `${HEAD}<workbook xmlns="${S}" xmlns:r="${R}"><sheets>${names.map((n, i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': rels(names.map((_, i) => [`rId${i + 1}`, 'worksheet', `worksheets/sheet${i + 1}.xml`])),
  }
  pages.forEach((p, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = `${HEAD}<worksheet xmlns="${S}" xmlns:r="${R}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetData/><pageMargins left="0" right="0" top="0" bottom="0" header="0" footer="0"/><pageSetup paperSize="9" orientation="${p.widthMm > p.heightMm ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="1"/><drawing r:id="rId1"/></worksheet>`
    files[`xl/worksheets/_rels/sheet${i + 1}.xml.rels`] = rels([['rId1', 'drawing', `../drawings/drawing${i + 1}.xml`]])
    files[`xl/drawings/drawing${i + 1}.xml`] = `${HEAD}<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="${A}" xmlns:r="${R}"><xdr:absoluteAnchor><xdr:pos x="0" y="0"/><xdr:ext cx="${emu(p.widthMm)}" cy="${emu(p.heightMm)}"/>${picture('xdr', 1, 0, 0, emu(p.widthMm), emu(p.heightMm))}<xdr:clientData/></xdr:absoluteAnchor></xdr:wsDr>`
    files[`xl/drawings/_rels/drawing${i + 1}.xml.rels`] = rels([['rId1', 'image', `../media/page${i + 1}.jpeg`]])
    files[`xl/media/page${i + 1}.jpeg`] = p.jpeg
  })
  if (rows.length) {
    // Texte en chaînes : Excel ne l'exécute jamais comme une formule.
    const text = (ref: string, v: string) => `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`
    files[`xl/worksheets/sheet${names.length}.xml`] = `${HEAD}<worksheet xmlns="${S}"><cols><col min="1" max="1" width="8" customWidth="1"/><col min="2" max="2" width="100" customWidth="1"/></cols><sheetData><row r="1">${text('A1', 'Page')}${text('B1', 'Texte')}</row>${rows.map(([n, t], i) => `<row r="${i + 2}"><c r="A${i + 2}"><v>${n}</v></c>${text(`B${i + 2}`, t)}</row>`).join('')}</sheetData></worksheet>`
  }
  return pack(files)
}
