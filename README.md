# Civil Notes AI

Cahier numérique pour tablette (cible : Samsung Galaxy Tab S9 FE avec S Pen). **Version 0.8 — cahier, S Pen, photos, PDF, Word, Excel, PowerPoint, outils d’ingénierie. Sans IA.**

## Installation

Prérequis : Node.js 22 ou plus récent (PC Windows, macOS ou Linux).

    npm install
    npm run dev        # développement : ouvrir l'adresse « Network » sur la tablette (même Wi-Fi)
    npm run build      # produit le dossier dist/

Pour installer sur la tablette avec usage hors connexion, héberger `dist/` sur une adresse **HTTPS**,
l'ouvrir dans Chrome puis « Ajouter à l'écran d'accueil ». En simple HTTP sur le réseau local,
l'application fonctionne mais sans mode hors connexion.

Les notes sont liées à l'adresse utilisée : changer d'adresse ne les transfère pas. Utiliser
« Exporter tout » puis « Importer ».

## Tests

    npm test           # géométrie, reconnaissance de formes, fusion des sauvegardes, recherche
    npm run build && npm run test:e2e   # parcours complet dans Chromium (nécessite Playwright)

Le stylet est **simulé** dans les tests : la pression, l'inclinaison, la latence et le rejet de la paume
restent à vérifier sur la vraie tablette.

Voir [docs/architecture.md](docs/architecture.md).

## Installer sur la tablette (usage hors connexion)

1. `npm run build`, puis héberger le contenu de `dist/` sur un site en **https** (par exemple GitHub Pages).
2. Ouvrir l'adresse dans Chrome sur la tablette, puis menu ⋮ › « Installer l'application » (ou « Ajouter à l'écran d'accueil »).
3. Les notes d'une autre adresse ne suivent pas : faire une sauvegarde, puis la restaurer dans l'application installée.
