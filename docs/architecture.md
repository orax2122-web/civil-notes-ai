# Architecture

React + TypeScript (prototype web), sans serveur en phase 1.

| Fichier | Rôle |
|---|---|
| `src/model.ts` | Types, modèles de page, fusion des sauvegardes, recherche |
| `src/db.ts` | Stockage IndexedDB (`folders`, `notebooks`, `pages`), écriture des seuls changements |
| `src/geometry.ts` | Sélection, gomme, reconnaissance de formes, règle |
| `src/render.ts` | Dessin du papier et des objets sur canvas |
| `src/Canvas.tsx` | Entrées stylet/doigt/souris, zoom, outils |
| `src/App.tsx` | Cahiers, pages, barres d'outils, sauvegarde |

## Données

Chaque trait, forme ou texte est un objet modifiable (jamais une image aplatie). Dimensions du papier en
millimètres, objets en pixels CSS à 96 dpi. Les identifiants sont stables. Toute évolution du format doit
continuer à lire la version 1 (`app: "civil-notes-ai"`, `version: 1`).

## Feuille de route

| Phase | Contenu | État |
|---|---|---|
| 1 | Cahier numérique et S Pen | Livrée, essayée sur tablette |
| 2 | Photos et PDF | Livrée (OCR non inclus) |
| 3 | DOCX, XLSX, PPTX | Livrée, à valider avec de vrais fichiers |
| 4 | Claude | À faire |
| 5 | Insertion des réponses dans les notes | À faire |
| 6 | Modules scientifiques | À faire |
| 7 | Sécurité, sauvegardes, application Android | À faire |

Claude (phase 4) demandera un serveur qui garde la clé API Anthropic ; aucune clé dans le client.
La version Android native (Kotlin, Compose, Ink API) reste l'option pour la latence minimale.

## Limites de la phase 1

- La recherche porte sur les titres, noms de cahiers et textes tapés, pas sur l'écriture manuscrite.
- La gomme efface un trait entier.
- L'historique Annuler/Rétablir est perdu à la fermeture.
- Règle : longueur fixe de 15 cm.

## Bouton du S Pen (constaté sur Samsung Galaxy Tab S9 FE, Chrome)

Bouton enfoncé, le contact n'émet **aucun `pointerdown`** ni `buttons=2/32` : seulement des `pointermove`
avec `buttons=1`. `Canvas.tsx` traite ce cas comme la gomme. Ne pas supprimer ; le test « contact sans
pointerdown = gomme » le couvre. Le menu ☰ « Diagnostic S Pen » montre les signaux reçus.

## Phase 2 : fichiers, PDF et photos

- `src/assets.ts` : lecture des PDF (pdf.js 4) et préparation des photos (2000 px au plus).
- `src/export.ts` : PDF annoté (pdf-lib). Les pages d'origine sont recopiées, le texte reste sélectionnable ;
  les commentaires deviennent des notes PDF. Un PDF protégé est exporté en images.
- `src/backup.ts` : la sauvegarde JSON contient les fichiers importés (base64).
- IndexedDB version 2 : nouveau magasin `assets`, données existantes inchangées.
- Double toucher du doigt (dessin au doigt désactivé) : bascule stylo / gomme.

Limites : pas d'OCR ni de reconnaissance de formules ; certaines images de PDF numérisés (JPX) peuvent ne pas
s'afficher ; les fichiers d'un cahier supprimé restent stockés sur l'appareil.

## Phase 3 : Word, Excel, PowerPoint (`src/office/`)

| Format | Affichage | Export |
|---|---|---|
| DOCX | `docx-preview`, puis une image par page | PDF annoté ; original inchangé |
| PPTX | moteur interne (formes, texte, images, tableaux, graphiques simples, notes) | PDF annoté ; original inchangé |
| XLSX | tableau, formules, graphiques simples (valeurs mémorisées) | XLSX (seules les cellules modifiées sont réécrites), CSV |
| CSV | tableau | CSV |

Non pris en charge : DOC, XLS, PPT (les convertir dans Office) ; réécriture de DOCX/PPTX ; SmartArt, animations,
EMF/WMF ; création de tableaux ou de graphiques. La mise en page est approchée, pas identique à Office.
Recalcul dans l'application : fonctions courantes seulement (`formula.ts`) ; sinon la formule est affichée.
Excel recalcule tout à l'ouverture d'un fichier modifié.

## Import unique (0.4)

Un seul bouton « Importer ». Pour XLSX et CSV, au choix : pages à annoter (`sheetpages.ts`, 60 pages au plus) ou tableau modifiable. L'original est toujours conservé.

## Calculatrice (0.5)

`src/calc.ts` (calcul) et `src/Calculator.tsx` (clavier flottant). Entièrement locale.
L'intégration d'une IA (phases 4 et 5) est abandonnée à la demande de l'utilisateur.

## Outils d'ingénierie (0.5)

Onglet « Outils » : calculatrice, conversion d'unités, graphiques, poutres isostatiques (`src/eng/`, sans `eval`, sans réseau). Le calcul de poutre couvre deux appuis et console ; il ne vérifie pas les contraintes ni les normes.

## Calculatrice scientifique (0.6)

Trigonométrie (DEG, RAD, GRAD), hyperboliques, puissances et racines, factorielle, combinaisons, mémoire, historique, affichage normal, scientifique ou ingénieur.

## Maths avancées (0.7)

`src/eng/advanced.ts` : équations (recherche numérique sur un intervalle), systèmes linéaires, matrices (12×12 au plus), statistiques, intégrale (Simpson, refusée si instable) et dérivée numérique.

## 0.8 : sauvegarde, structures, fluidité, installation

- `safety.ts` : rappel si des changements n'ont pas été sauvegardés (jamais, ou plus de 7 jours).
- `eng/structures.ts` : sections, poutres continues (méthode des rigidités), treillis plan articulé.
- Écriture : contour des traits mis en cache, points prévus pendant le tracé, lissage réduit.
- Installation : `public/sw.js` met tous les fichiers en réserve ; inactif dans la page claude.ai.

## 0.9 : capture

Outil ✂️ : zone ou page entière en PNG ; enregistrer, copier ou coller dans le cahier. Capture le contenu des pages seulement, pas l'écran de la tablette.

## 0.10 : ruban

Onglets Fichier, Accueil, Insertion, Outils, Affichage, avec les commandes groupées. Fichier et Cahiers (☰) s'ouvrent dans le panneau latéral.

## 0.11 : fenêtre de recherche

🔍 (ou Ctrl+F) : mot-clé dans tous les cahiers ou le cahier ouvert. Pas de recherche dans l'écriture manuscrite.

## 0.12 : épaisseur et gomme

Appui long (ou clic droit) sur un outil de tracé ou la gomme : trait de 0,5 à 16, gomme de 6 à 100 px à l'écran (aussi utilisée par le bouton du S Pen). La gomme efface des traits entiers.

## 0.13 : enregistrement clarifié

Enregistrement automatique annoncé ; 💾 / Ctrl+S ouvre « Enregistrer sous » avec un choix expliqué par format ; « sauvegarde » devient « copie de secours ».

## 0.15 : écran « Mes notes »

Affiché à l'ouverture (désactivable dans Affichage) : 4 notes récentes, puis toutes les notes, avec vignettes, recherche et tri. 📚 y revient.

## 0.16 : menu sur « Mes notes »

L'en-tête et le ruban restent visibles au-dessus de l'écran ; une commande du ruban revient à la page.

## 0.17 : essai du moteur Python

Page séparée `essai-moteur/`. `scripts/fetch-engine.mjs` prépare `dist/pyodide` (Pyodide 314.0.8, SymPy, NumPy, SciPy, environ 35 Mo) au moment de la construction ; le service worker le met en réserve au premier usage. Dans un environnement avec relais réseau : `NODE_USE_ENV_PROXY=1 npm run build`.

## 0.18 : module Calculatrice scientifique

`src/sci/` : systèmes de 2 à 5 inconnues. Linéaires résolus en TypeScript avec des fractions exactes (six méthodes, démonstration, vérification) ; non linéaires par Newton-Raphson amorti dans le moteur Python (`public/moteur/`). Historique dans la table `history` (base version 3), inclus dans la copie de secours.

0.18.1 : l'historique passe dans la base `civil-notes-sci` ; la base des notes est ouverte dans sa version actuelle, sans mise à niveau (l'écran « Chargement… » pouvait rester bloqué).

## 0.19 : équations et matrices

Un seul bouton « Calculatrice scientifique » (la petite calculatrice est dans le module). Équations à une inconnue dans le moteur (`equation.py`). Matrices en fractions exactes (`matrix.ts`) ; valeurs propres et QR dans le moteur (`matrix.py`).

## 0.20 : analyse

Onglets Dérivées, Intégrales, Limites et séries (`analysis.ts`, `Analysis.tsx`, `public/moteur/analysis.py`).

## 0.21 : algèbre, complexes, trigonométrie

Trois onglets sur le même formulaire que l'analyse ; calculs dans `public/moteur/algebra.py`.

## 0.22 : béton armé

`src/sci/concrete.ts` (calculs, sans moteur Python) : Eurocodes, CSA A23.3, ACI 318-19, BAEL 91 mod. 99. La norme choisie est retenue dans `cn:norm`.

## 0.23 : fiches de calcul, portiques, PDF

`sheets.ts` (résistance des matériaux, hydraulique, géotechnique, probabilités), `frame.ts` (rigidité directe), `pdf.ts` (export d'une démonstration, texte rendu en image).

## 0.24 : calculatrice sur la feuille

Fenêtre flottante dans la zone de la page ; insertion du résultat ou de la démonstration (pages ajoutées au besoin, diagramme en image).

## 0.25 : réorganisation

Menu par familles dans la calculatrice ; fenêtres d'outils non bloquantes à côté de la feuille ; doublons Équations, Matrices et Intégrale retirés du ruban.

## 0.26 : formulaire

Figures dessinées en SVG (`shapes.ts`), feuilles A4 générées en image (`formulaSheet.ts`).

## 0.27 : post-it et marque-pages

Élément `note` (dessiné sous les traits posés après lui) et champ `bookmark` de la page.

## 0.28 : onglet Options et image de fond

L'image de fond ne s'affiche que derrière « Mes notes » (préférence locale depuis 0.29, hors sauvegarde). Les réglages ont quitté Affichage pour Options.
Thèmes sombres : attribut `data-palette` (`themes.ts`, `style.css`) ; « Feuille sombre » est un filtre d'affichage seulement.

## 0.31 : prise de notes

Gomme partielle (`cutStroke`), copier-coller entre pages, changement de page par glissement, audio par page (`Audio.tsx`, champ `audio`).

## 0.32 : volet des pages

`PagesPanel.tsx` : miniatures (dessinées à l'approche de l'écran), ouvert d'office pour un document importé.

## 0.33 : menu ⋮ des cartes

Rangement manuel (`Notebook.order`, tri « mon ordre »), dossier, renommage et suppression depuis « Mes notes ».
0.34 : le rangement se fait en glissant les cartes (mode « Déplacer »).

## 0.35 : dossiers et corbeille sur « Mes notes »

`HomeSide.tsx` ; `Notebook.deletedAt`, et `withoutTrash` masque la corbeille au reste de l'application (les sauvegardes l'incluent).

## 0.36 : fenêtre unique et dessin partiel

`single.tsx` (Web Locks : une seule fenêtre écrit) ; `paint.ts` (seule la zone modifiée de la feuille est redessinée).

## 0.37 : dossiers du programme

`program.ts` : dossiers créés une seule fois (clé `cn:program`), repliés au départ.
