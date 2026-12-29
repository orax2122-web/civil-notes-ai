/**
 * Polices de mêmes dimensions que celles de Microsoft (Carlito pour Calibri, Caladea pour Cambria,
 * Arimo pour Arial, Tinos pour Times New Roman ; licence OFL), absentes d'Android.
 */
import f0 from '@fontsource/carlito/files/carlito-latin-400-normal.woff2?inline'
import f1 from '@fontsource/carlito/files/carlito-latin-400-italic.woff2?inline'
import f2 from '@fontsource/carlito/files/carlito-latin-700-normal.woff2?inline'
import f3 from '@fontsource/carlito/files/carlito-latin-700-italic.woff2?inline'
import f4 from '@fontsource/carlito/files/carlito-greek-400-normal.woff2?inline'
import f5 from '@fontsource/carlito/files/carlito-greek-700-normal.woff2?inline'
import f6 from '@fontsource/caladea/files/caladea-latin-400-normal.woff2?inline'
import f7 from '@fontsource/caladea/files/caladea-latin-400-italic.woff2?inline'
import f8 from '@fontsource/caladea/files/caladea-latin-700-normal.woff2?inline'
import f9 from '@fontsource/caladea/files/caladea-latin-700-italic.woff2?inline'
import f10 from '@fontsource/arimo/files/arimo-latin-400-normal.woff2?inline'
import f11 from '@fontsource/arimo/files/arimo-latin-400-italic.woff2?inline'
import f12 from '@fontsource/arimo/files/arimo-latin-700-normal.woff2?inline'
import f13 from '@fontsource/arimo/files/arimo-latin-700-italic.woff2?inline'
import f14 from '@fontsource/arimo/files/arimo-greek-400-normal.woff2?inline'
import f15 from '@fontsource/arimo/files/arimo-greek-700-normal.woff2?inline'
import f16 from '@fontsource/tinos/files/tinos-latin-400-normal.woff2?inline'
import f17 from '@fontsource/tinos/files/tinos-latin-400-italic.woff2?inline'
import f18 from '@fontsource/tinos/files/tinos-latin-700-normal.woff2?inline'
import f19 from '@fontsource/tinos/files/tinos-latin-700-italic.woff2?inline'
import f20 from '@fontsource/tinos/files/tinos-greek-400-normal.woff2?inline'
import f21 from '@fontsource/tinos/files/tinos-greek-700-normal.woff2?inline'

const L = 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD'
const FACES: [string, number, string, string, string][] = [
  ['Calibri', 400, 'normal', L, f0],
  ['Calibri Light', 400, 'normal', L, f0],
  ['Calibri', 400, 'italic', L, f1],
  ['Calibri Light', 400, 'italic', L, f1],
  ['Calibri', 700, 'normal', L, f2],
  ['Calibri Light', 700, 'normal', L, f2],
  ['Calibri', 700, 'italic', L, f3],
  ['Calibri Light', 700, 'italic', L, f3],
  ['Calibri', 400, 'normal', 'U+0370-03FF', f4],
  ['Calibri Light', 400, 'normal', 'U+0370-03FF', f4],
  ['Calibri', 700, 'normal', 'U+0370-03FF', f5],
  ['Calibri Light', 700, 'normal', 'U+0370-03FF', f5],
  ['Cambria', 400, 'normal', L, f6],
  ['Cambria', 400, 'italic', L, f7],
  ['Cambria', 700, 'normal', L, f8],
  ['Cambria', 700, 'italic', L, f9],
  ['Arial', 400, 'normal', L, f10],
  ['Helvetica', 400, 'normal', L, f10],
  ['Arial', 400, 'italic', L, f11],
  ['Helvetica', 400, 'italic', L, f11],
  ['Arial', 700, 'normal', L, f12],
  ['Helvetica', 700, 'normal', L, f12],
  ['Arial', 700, 'italic', L, f13],
  ['Helvetica', 700, 'italic', L, f13],
  ['Arial', 400, 'normal', 'U+0370-03FF', f14],
  ['Helvetica', 400, 'normal', 'U+0370-03FF', f14],
  ['Arial', 700, 'normal', 'U+0370-03FF', f15],
  ['Helvetica', 700, 'normal', 'U+0370-03FF', f15],
  ['Times New Roman', 400, 'normal', L, f16],
  ['Times New Roman', 400, 'italic', L, f17],
  ['Times New Roman', 700, 'normal', L, f18],
  ['Times New Roman', 700, 'italic', L, f19],
  ['Times New Roman', 400, 'normal', 'U+0370-03FF', f20],
  ['Times New Roman', 700, 'normal', 'U+0370-03FF', f21],
]

export const officeFontCss = FACES.map(([family, weight, style, range, url]) =>
  `@font-face{font-family:"${family}";font-weight:${weight};font-style:${style};unicode-range:${range};src:url(${url}) format("woff2")}`).join('')

let ready: Promise<unknown> | null = null
/** À attendre avant de mesurer ou de dessiner un document. */
export function loadOfficeFonts() {
  return (ready ??= (async () => {
    const style = document.createElement('style')
    style.textContent = officeFontCss
    document.head.append(style)
    await Promise.all(FACES.map(([family, weight, s, range]) => document.fonts.load(`${s} ${weight} 16px "${family}"`, range === L ? 'a' : 'α'))).catch(() => {})
  })())
}
