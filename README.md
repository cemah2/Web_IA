# Atlas : workbookIA et workbookMaths, à manipuler

Site : **https://cemah2.github.io/Web_IA/**

Une vitrine interactive pour deux cours en français, à faire seul :
[workbookIA](https://github.com/cemah2/workbookIA) (machine learning et deep learning) et
[workbookMaths](https://github.com/cemah2/workbookMaths) (les maths qui vont avec).

- **91 pages de chapitre** générées depuis les dépôts : l'essentiel en dix lignes, les images mentales, les figures et
  animations, les prérequis, les notions, et un lien vers la fiche complète.
- **Un parcours unique** : avant chaque chapitre d'IA, les chapitres de maths qui le préparent.
- **66 labs**, de la remise à niveau (flottants, systèmes, fonctions, Σ, suites, exp et log) aux LLM : simulations 3D,
  modèles qui apprennent en direct dans le navigateur (MLP, GAN 2D, CNN CIFAR-10 du MP5, REINFORCE sur CartPole,
  transfer learning sur les features du VGG), la différentiation automatique dans ses deux modes, un vrai modèle d'embeddings (Transformers.js), SQL (sql.js), Python et
  scikit-learn (Pyodide).
- **Les 40 explorateurs** de workbookMaths, ouverts directement.
- **Une carte 3D** des chapitres et de leurs prérequis.
- **Glossaire, formulaire, flashcards** (répétition espacée FSRS), recherche plein texte.
- **Ma progression** : chapitres vus, labs, défis réussis, flashcards, avec une sauvegarde à exporter et réimporter.
- **Les notebooks de workbookMaths dans le navigateur** (JupyterLite, noyau Pyodide) : sans compte ni installation,
  les vérifications `wbm.check` et les tests de `mymath` y tournent ; les solutions ne sont pas publiées.
- **Hors ligne et installable** : les pages ouvertes sont gardées, et la page « Hors ligne » télécharge tout le site
  (26 Mo, 93 Mo avec les figures) ; l'Atlas s'installe comme une application.

Les solutions des exercices ne sont pas publiées.

## Comment c'est construit

Les deux workbooks sont des sous-modules git (`workbooks/`), utilisés en lecture seule. La construction :

```bash
git submodule update --init --remote --depth 1   # dernière version des workbooks
pip install numpy
npm ci
npm run data      # scripts/extract.py, convert_cifar.py, embeddings.py → src/data/generated, public/wb, public/data
npm run dev       # http://localhost:4321/Web_IA/
pip install jupyterlite-core==0.8.8 jupyterlite-pyodide-kernel==0.8.7 jupyter-server
python3 scripts/jupyterlite.py   # facultatif : les notebooks de workbookMaths dans public/jupyterlite/
npm run build     # astro build, puis l'index Pagefind, puis scripts/pwa.mjs (service worker et copie hors ligne)
```

Le workflow `.github/workflows/deploy.yml` reconstruit et publie le site sur GitHub Pages à chaque push et chaque nuit,
pour suivre les mises à jour des workbooks. Avant de publier, il lance `npm test` (`tests/smoke.mjs`) : chaque page et
chaque lab s'ouvre sans erreur JavaScript, les scènes 3D dessinent quelque chose (WebGL logiciel), aucun lien interne
n'est cassé, et le site fonctionne sans réseau (lab déjà ouvert, page de secours, copie complète). Si un test échoue, rien n'est publié et la version précédente reste en ligne. Il vérifie aussi
(`scripts/check_transfer.py`) que les features du lab de transfer learning correspondent toujours au modèle du MP5, et
les recalcule sinon.

```bash
npm run build && npm test          # en local : npx playwright install chromium la première fois
```

| Dossier | Contenu |
|---|---|
| `scripts/` | extraction des données (syllabus, fiches, glossaires, formulaires, flashcards, figures), conversion du modèle CIFAR-10 (sans PyTorch), embeddings PPMI-SVD, résultats précalculés des workbooks, ressources texte, manchots |
| `public/samples/` | images CIFAR-10 et features du VGG pour les labs CNN et transfer learning, versionnées : `scripts/transfer_features.py` les régénère hors ligne à partir du jeu de test CIFAR-10 (à relancer si le modèle du MP5 change) |
| `src/pages/` | les pages (Astro) |
| `src/labs/` | les labs (React, Three.js) et leur catalogue `registry.ts` |
| `src/components/` | recherche, flashcards, carte des notions, ligne du parcours |
| `scripts/pwa.mjs`, `scripts/sw-template.js` | après la construction : `dist/sw.js` (pages en réseau d'abord, scripts gardés, Pyodide gardé après la première utilisation) et `dist/offline-pack.json` (la liste des fichiers de la copie hors ligne, avec leur empreinte pour ne retélécharger que ce qui change) |
| `scripts/jupyterlite.py` | les notebooks d'exercices de workbookMaths pour JupyterLite : notebooks, énoncés, indices, `wbm`, squelettes de `mymath` et tests ; jamais `solutions/`. Comme Pyodide ne lance pas de processus, `python -m pytest` tourne dans le noyau ; une cellule ajoutée charge les paquets des tests, et les cellules qui comparent à la référence (non publiée) le disent |
| `src/styles/global.css` | le design system (palette des workbooks, réglure Séyès, marge rouge) |

## Ajouter un lab

1. Écrire le composant dans `src/labs/<nom>.tsx` (export par défaut).
2. L'ajouter à `src/labs/loaders.ts`.
3. Décrire le lab dans `src/labs/registry.ts` : thème, chapitres liés, prédiction 🔮, liste « À observer », explication.
