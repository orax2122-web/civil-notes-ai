/** Dossiers du programme de génie civil (cheminement régulier) : année, session, cours, puis Cours, Devoirs, Examens. */
import type { Folder } from './model'

const YEARS: [string, [string, string][]][] = [
  ['1re année', [
    ['Automne', 'FRAN1500 Communication orale;MATH1073 Calcul différentiel'],
    ['Hiver', 'FRAN1600 Communication écrite;MATH1173 Calcul intégral'],
    ['Profil 1 (automne ou hiver)', 'PHYS1373 Électricité et magnétisme;GCIV1011 Initiation au travail en ingénierie;GELE1012 Outils d’ingénierie'],
    ['Profil 2 (automne ou hiver)', 'CHIM1013 Chimie générale I;GMEC1013 Dessin et conception en ingénierie;GMEC1014 Matériaux en ingénierie'],
  ]],
  ['2e année', [
    ['Automne', 'GCIV2010 Statique;GELE2012 Circuits électriques;MATH2023 Analyse mathématique appliquée;STAT2603 Probabilités et statistique;- Cours au choix'],
    ['Hiver', 'GCIV2210 Résistance des matériaux;GCIV2710 Géomatique;GMEC2311 Dynamique;MATH2123 Algèbre et analyse vectorielle;- Cours au choix'],
  ]],
  ['3e année', [
    ['Automne', 'GCIV3110 Matériaux de construction;GCIV3210 Concepts des structures;GCIV3410 Sciences de la terre;GMEC3601 Mécanique des fluides;MATH3503 Équations différentielles I'],
    ['Hiver', 'GCIV3220 Analyse des structures;GCIV3420 Mécanique des sols;GCIV3640 Hydraulique et hydrologie;GCIV3750 Conception des routes;SOCI3320 Technologies et sociétés'],
  ]],
  ['4e année', [
    ['Automne', 'ADMN4291 Systèmes administratifs;GCIV4011 Développement durable;GCIV5975 Gestion des projets en ingénierie;- Cours à option 1;- Cours au choix'],
    ['Hiver', 'GCIV4310 Charpentes métalliques;GCIV4330 Béton armé;GCIV4430 Fondations;GCIV4550 Traitement des eaux;GCIV4650 Hydraulique urbaine'],
  ]],
  ['5e année', [
    ['Automne', 'GCIV5010 Lois et déontologie;GCIV5410 Géologie de l’ingénieur;GCIV5902 Ateliers de génie civil;GCIV5904 Projet de génie civil;- Cours à option 2'],
    ['Hiver', 'GCIV5904 Projet de génie civil (suite);GELE4010 Économie en ingénierie;- Cours à option 3;- Cours à option 4;- Cours à option 5'],
  ]],
]
const PARTS = ['Cours', 'Devoirs', 'Examens']

/** Identifiants fixes : ajouter deux fois ne crée pas de doublon et n'écrase pas un nom changé. */
export function programFolders(): Folder[] {
  const out: Folder[] = []
  const add = (id: string, name: string, parentId: string | null) => { out.push({ id, name, parentId, updatedAt: 1 }); return id }
  YEARS.forEach(([year, sessions], y) => {
    const yearId = add(`prog-${y + 1}`, year, null)
    sessions.forEach(([session, courses], s) => {
      const sessionId = add(`${yearId}-${s + 1}`, session, yearId)
      courses.split(';').forEach((course, c) => {
        const code = course.slice(0, course.indexOf(' ')), title = course.slice(code.length + 1)
        const courseId = add(`${sessionId}-${String(c + 1).padStart(2, '0')}`, code === '-' ? title : `${code} · ${title}`, sessionId)
        PARTS.forEach((part, p) => add(`${courseId}-${p + 1}`, part, courseId))
      })
    })
  })
  return out
}

/** « Devoirs » seul ne dit rien : on y ajoute le sigle du cours. */
export function folderLabel(folders: Folder[], f: Folder) {
  if (!f.id.startsWith('prog-') || !PARTS.includes(f.name)) return f.name
  const course = folders.find((x) => x.id === f.parentId)
  return course ? `${course.name.split(' · ')[0]} · ${f.name}` : f.name
}
