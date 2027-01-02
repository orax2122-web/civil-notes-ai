# Civil Notes AI

Cahier numérique pour tablette, pensé pour les études en génie civil (cible : Samsung Galaxy Tab S9 FE avec S Pen).
**Version 0.61.0.** Images importées : appui long pour les prendre, glisser pour les déplacer, deux doigts ou la poignée ronde pour les tourner. Les documents importés défilent en continu, page après page, avec de l’élan ; on écrit sur n’importe quelle page visible. Changement de page plus fluide : pages voisines préparées d’avance, glissement animé, geste plus court (aussi sur le côté). Appui long sur « Mes notes » : sélectionner plusieurs documents pour les déplacer, les combiner ou les mettre à la corbeille. Classement des documents à combiner : glisser les vignettes ou trier par nom. Meilleur affichage des Word et PowerPoint : puces, numéros, polices de mêmes dimensions que celles de Microsoft (Carlito, Caladea, Arimo, Tinos ; licence OFL). Modification des fichiers importés : texte des Word et PowerPoint (copie « modifié », mise en forme gardée), retouche des images, passage caché et retapé sur les PDF et images (le texte d’origine d’un PDF n’est pas réécrit). Tous les fichiers s’importent : PDF, Office récent, images et textes s’affichent ; les autres sont gardés tels quels, à ouvrir ailleurs. « Enregistrer sous » propose PDF, Word, PowerPoint, Excel, CSV (tableurs), PNG et le fichier Civil Notes ; dans Word, PowerPoint et Excel, les pages sont des images. Un trait ou un cercle tracé avec un instrument peut ensuite être déplacé. L'application n'intègre aucune IA.

Application en ligne : https://orax2122-web.github.io/civil-notes-ai/

## Ce qu'elle fait

- **Écriture** : stylo, crayon, surligneur, gomme partielle ou par trait, formes redressées, lasso, post-it, marque-pages.
- **Instruments** : règle, équerre et rapporteur, compas.
- **Rangement** : accueil « Mes notes », dossiers préparés par année, session et cours (Cours, Devoirs, Examens), favoris, corbeille des cahiers, recherche par mot clé dans le texte saisi.
- **Documents** : photos, PDF (annotation et export), Word, Excel et PowerPoint avec les limites décrites dans l'application, miniatures des pages, combinaison de PDF et d’images dès l’importation, ou de cahiers déjà dans l’application.
- **Cours** : enregistrement audio rattaché à la page.
- **Calcul** : calculatrice scientifique, outils de génie civil et formulaire de figures géométriques. Les résultats sont à vérifier avant tout usage réel.
- **Présentation** : thèmes sombres, modèles de page, image de fond sur l'accueil.

## Ce qu'elle ne fait pas

- Aucune recherche dans l'écriture manuscrite ni conversion de l'écriture en texte.
- Aucune synchronisation entre appareils.

## Vos notes et leur sauvegarde

Les notes restent **uniquement sur l'appareil**, liées à l'adresse utilisée. Ce dépôt n'en contient aucune copie.

- Faire régulièrement une sauvegarde (bouton 💾) et la ranger ailleurs, par exemple dans un espace en ligne.
- Effacer les données du site dans le navigateur efface aussi les notes.
- L'image de fond de « Mes notes » n'est pas incluse dans la sauvegarde.
- Un enregistrement audio en cours est perdu si l'application se ferme avant l'arrêt.

Une seule fenêtre écrit à la fois : ouvrir l'application ailleurs met la précédente en pause.

## Installer sur la tablette

1. Ouvrir l'adresse de l'application dans Chrome.
2. Menu ⋮, puis « Installer l'application » ou « Ajouter à l'écran d'accueil ».

## Développement

Prérequis : Node.js 22 ou plus récent.

    npm install
    npm run dev        # ouvrir l'adresse « Network » sur la tablette (même Wi-Fi)
    npm run build      # produit le dossier dist/

Chaque envoi sur `main` construit et met en ligne l'application avec GitHub Pages.

## Tests

    npm test                            # tests unitaires
    npm run build && npm run test:e2e   # parcours dans Chromium (nécessite Playwright)

Le stylet est **simulé** dans les tests : la pression, l'inclinaison, la latence et le rejet de la paume
restent à vérifier sur la vraie tablette.

Voir [docs/architecture.md](docs/architecture.md).
