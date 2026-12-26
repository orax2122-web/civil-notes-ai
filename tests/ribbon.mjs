// Onglet du ruban où se trouve chaque commande.
const TABS = {
  Accueil: ['Annuler', 'Rétablir', 'Stylo', 'Stylo plume', 'Crayon', 'Surligneur', 'Gomme', 'Sélection', 'Déplacer la page'],
  Insertion: ['Texte', 'Commentaire', 'Droite', 'Rectangle', 'Ellipse', 'Capture de zone'],
  Affichage: ['Règle', 'Équerre', 'Rapporteur', "Ajuster à l'écran", 'Zoom avant', 'Zoom arrière'],
  Options: ['Formes auto', 'Dessin au doigt', 'Modèle de page', 'Mode sombre'],
}
/** Ouvre l'onglet voulu avant de toucher la commande. */
export async function reach(page, name) {
  const tab = Object.keys(TABS).find((t) => TABS[t].includes(name))
  if (tab) await page.getByRole('button', { name: tab, exact: true }).click()
}
