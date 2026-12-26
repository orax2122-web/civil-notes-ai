// claude.ai refuse le caractère U+FFFD brut (présent dans une bibliothèque PDF) : on l'écrit échappé.
import { readFileSync, writeFileSync } from 'node:fs'
const f = new URL('../dist/index.html', import.meta.url)
writeFileSync(f, readFileSync(f, 'utf8').replaceAll('\uFFFD', '\\uFFFD'))
