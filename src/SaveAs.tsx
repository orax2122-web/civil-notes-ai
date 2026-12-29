/** Fenêtre « Enregistrer sous », présentée comme celle de Windows : emplacement, types de fichier, nom. */
import { useState } from 'react'
import { canChoosePlace } from './files'
import { FolderPicker, folderTrail } from './FolderPicker'
import type { Folder } from './model'

interface Format { id: string; ext: string; color: string; title: string; help: string }
const f = (id: string, ext: string, color: string, title: string, help: string): Format => ({ id, ext, color, title, help })

const PDF = '#c62f2f', WORD = '#1f5fbf', POINT = '#b8336a', EXCEL = '#1d7a46', OTHER = '#5d7590'
const APP = [
  f('cn', 'json', '#1763a6', 'Fichier Civil Notes', 'Modifiable, à rouvrir dans l’application.'),
  f('copy', '', OTHER, 'Copie du cahier', 'Un double dans l’application.'),
]
/** Pages écrites : les fichiers Office contiennent l'image des pages. */
const PAGES: [string, Format[]][] = [
  ['Documents PDF', [f('pdf', 'pdf', PDF, 'PDF de tout le cahier', 'Pour remettre un travail ou imprimer.'), f('pdf-page', 'pdf', PDF, 'PDF de cette page', 'Une seule page.')]],
  ['Microsoft Office', [f('docx', 'docx', WORD, 'Word', 'Une page du cahier par page.'), f('pptx', 'pptx', POINT, 'PowerPoint', 'Une page par diapositive.'), f('xlsx', 'xlsx', EXCEL, 'Excel', 'Une page par feuille.')]],
  ['Image', [f('png', 'png', OTHER, 'Image de cette page', 'Format PNG.')]],
  ['Civil Notes', APP],
]
const SHEETS = (csvOnly: boolean): [string, Format[]][] => [
  ['Tableur', [...(csvOnly ? [] : [f('sheet-xlsx', 'xlsx', EXCEL, 'Excel', 'Avec vos modifications ; les formules sont conservées.')]), f('sheet-csv', 'csv', EXCEL, 'CSV', 'La première feuille, valeurs seulement.')]],
  ['Civil Notes', APP],
]

interface Props { name: string; original?: 'docx' | 'pptx'; sheet: 'none' | 'xlsx' | 'csv'; folders: Folder[]; folder: string | null; onFolder(id: string | null): void; onClose(): void }

export function SaveAs({ name, original, sheet, folders, folder, onFolder, onClose }: Props) {
  const own: [string, Format[]][] = original ? [['Votre fichier', [f('original', original, original === 'docx' ? WORD : POINT, original === 'docx' ? 'Votre fichier Word' : 'Votre fichier PowerPoint', 'Texte modifiable, sans votre écriture à la main.')]]] : []
  const groups = sheet === 'none' ? [...PAGES, ...own] : SHEETS(sheet === 'csv')
  const [format, setFormat] = useState(groups[0][1][0])
  const [picking, setPicking] = useState(false)
  const [big, setBig] = useState(false)
  const trail = folderTrail(folders, folder)
  const where = ['Mes notes', ...trail.map((x) => x.name)].join(' › ')
  return (
    <div className={big ? 'save-window big' : 'save-window'}>
      <nav className="explorer-bar" aria-label="Fenêtre Enregistrer sous">
        <h2>Enregistrer sous</h2>
        <div className="window-buttons">
          <button type="button" aria-label={big ? 'Restaurer la fenêtre' : 'Agrandir la fenêtre'} onClick={() => setBig(!big)}>{big ? '❐' : '□'}</button>
          <button type="button" className="close" aria-label="Fermer la fenêtre" onClick={onClose}>✕</button>
        </div>
      </nav>
      <div className="save-body">
        {groups.map(([title, list]) => (
          <fieldset key={title} className="formats">
            <legend>{title}</legend>
            {list.map((x) => (
              <label key={x.id} className={format.id === x.id ? 'format on' : 'format'}>
                <span className="sheet-icon" style={{ ['--c' as string]: x.color }} aria-hidden="true">{x.ext ? x.ext.toUpperCase() : '⧉'}</span>
                <span><b>{x.title}</b><small>{x.help}</small></span>
                <input type="radio" name="format" value={x.id} checked={format.id === x.id} onChange={() => setFormat(x)} />
              </label>
            ))}
          </fieldset>
        ))}
        {['docx', 'pptx', 'xlsx'].includes(format.id) && <p className="save-note">Vos pages sont placées en <b>image</b> : l’écriture ne devient pas du texte modifiable{format.id === 'xlsx' ? ' et aucun calcul n’est créé. Le texte tapé est recopié dans une feuille à part' : ''}.</p>}
        {sheet !== 'none' && <p className="save-note">Un tableur s’enregistre en tableur : pas de PDF ni de Word ici.</p>}
        {format.id === 'copy' && <button type="button" className="where" onClick={() => setPicking(true)}>Emplacement de la copie : {where} ▸</button>}
      </div>
      <div className="save-name">
        <label>Nom<input name="name" aria-label="Nom du fichier" defaultValue={name} /></label>
        <span className="ext">{format.ext ? `.${format.ext}` : ''}</span>
      </div>
      <p className="save-note">{format.id === 'copy' ? `La copie reste dans l’application : ${where}.` : canChoosePlace()
        ? 'Après « Enregistrer », la tablette vous demande le dossier.'
        : 'Les fichiers vont dans « Téléchargements ». Pour choisir le dossier : Chrome ⋮ › Paramètres › Téléchargements › « Demander où enregistrer ».'}</p>
      {picking && <FolderPicker folders={folders} start={folder} verb="Choisir ce dossier" onCancel={() => setPicking(false)} onPick={(id) => { onFolder(id); setPicking(false) }} />}
    </div>
  )
}
