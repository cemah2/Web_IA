// Catalogue of the interactive labs. Metadata only (static pages, search); components are in ./loaders.ts.

export type Theme = 'algebre' | 'analyse' | 'probas' | 'ml' | 'reseaux' | 'archi' | 'generatif' | 'rl' | 'llm' | 'eval';

export interface Lab {
  slug: string;
  title: string;
  theme: Theme;
  summary: string;
  chapters: string[];
  predict: string;
  observe: string[];
  explain: string;
  tech: '3D' | '2D' | 'ML en direct' | 'Simulation';
  flagship?: boolean;
}

export const THEMES: Record<Theme, { title: string; blurb: string }> = {
  algebre: { title: 'Algèbre linéaire et géométrie', blurb: 'Matrices, valeurs propres, SVD, projections : voir ce que fait une matrice.' },
  analyse: { title: 'Analyse et optimisation', blurb: 'Dérivées, gradients, surfaces, et les algorithmes qui les descendent.' },
  probas: { title: 'Probabilités et statistiques', blurb: 'Le hasard, les lois, l\'estimation et ce qu\'on peut en conclure.' },
  ml: { title: 'Machine learning classique', blurb: 'Classifieurs, frontières, noyaux, ensembles et validation.' },
  reseaux: { title: 'Réseaux de neurones', blurb: 'Neurones, rétropropagation, entraînement en direct.' },
  archi: { title: 'Architectures', blurb: 'Convolutions, récurrences, et un vrai CNN qui tourne dans ton navigateur.' },
  generatif: { title: 'Modèles génératifs', blurb: 'Autoencodeurs, GAN et diffusion.' },
  rl: { title: 'Apprentissage par renforcement', blurb: 'Récompenses, valeurs, politiques.' },
  llm: { title: 'Texte, Transformers et LLM', blurb: 'Tokens, embeddings, attention et génération.' },
  eval: { title: 'Évaluer, expliquer, déployer', blurb: 'Mesurer honnêtement, expliquer une prédiction, interroger les données.' },
};

export const labs: Lab[] = [
  {
    slug: 'matrice-3d', title: 'Une matrice déforme l\'espace', theme: 'algebre', tech: '3D', flagship: true,
    summary: 'Une matrice 3 × 3 transforme un cube, une sphère et la grille de l\'espace ; le déterminant est un volume.',
    chapters: ['maths-m09a', 'maths-m12a', 'maths-m12c', 'ia-0b', 'maths-r9'],
    predict: 'La matrice diag(2, 1, 0,5) : que devient le volume du cube unité ? Et si une colonne est la somme des deux autres ?',
    observe: [
      'Mets une valeur diagonale à 0 : le cube s\'écrase sur un plan et det A = 0.',
      'Échange deux colonnes : le volume ne change pas, mais le déterminant change de signe (le cube est retourné, comme dans un miroir).',
      'Choisis « cisaillement » : le volume reste 1 alors que les angles changent.',
      'Avec la matrice symétrique, les vecteurs propres (en orange) sont perpendiculaires et ne tournent pas : ils sont seulement étirés.',
      'Avec la rotation, il ne reste qu\'un vecteur propre réel : l\'axe de rotation.',
    ],
    explain: 'Les colonnes de $\\mathbf{A}$ sont les images des vecteurs de base : $\\mathbf{A}\\mathbf{e}_1$, $\\mathbf{A}\\mathbf{e}_2$, $\\mathbf{A}\\mathbf{e}_3$. Le cube unité devient le parallélépipède construit sur ces colonnes, de volume $|\\det \\mathbf{A}|$. Un **vecteur propre** vérifie $\\mathbf{A}\\mathbf{v} = \\lambda\\mathbf{v}$ : la matrice ne le fait pas tourner. Le curseur $t$ montre le chemin $(1 - t)\\,\\mathbf{I} + t\\,\\mathbf{A}$.',
  },
  {
    slug: 'svd-3d', title: 'La SVD en trois temps', theme: 'algebre', tech: '3D', flagship: true,
    summary: 'Toute matrice est une rotation, un étirement le long des axes, puis une autre rotation : une sphère devient un ellipsoïde.',
    chapters: ['maths-m12d', 'maths-m12c', 'ia-12', 'maths-mb4', 'ia-b4'],
    predict: 'Si une valeur singulière vaut 0, à quoi ressemble l\'image de la sphère ? Et que vaut alors le rang ?',
    observe: [
      'Pendant l\'étape « tourner » (Vᵀ), la sphère ne change pas de forme : seuls les axes colorés tournent.',
      'Pendant l\'étape « étirer » (Σ), les axes principaux deviennent ceux de l\'ellipsoïde, de longueurs σ₁ ≥ σ₂ ≥ σ₃.',
      'Mets σ₃ à 0 : l\'ellipsoïde devient un disque aplati, le rang tombe à 2. C\'est l\'approximation de rang faible.',
      'Le rapport σ₁/σ₃ (le conditionnement) dit à quel point la matrice écrase une direction.',
    ],
    explain: 'La décomposition en valeurs singulières écrit $\\mathbf{A} = \\mathbf{U}\\boldsymbol{\\Sigma}\\mathbf{V}^\\top$ : $\\mathbf{V}^\\top$ tourne (ou retourne) l\'espace, $\\boldsymbol{\\Sigma}$ étire chaque axe d\'un facteur $\\sigma_i \\ge 0$, $\\mathbf{U}$ tourne à nouveau. L\'image de la sphère unité est un ellipsoïde de demi-axes $\\sigma_i\\mathbf{u}_i$. Garder les $k$ plus grandes valeurs singulières donne la meilleure approximation de rang $k$ (Eckart-Young) : c\'est l\'idée de l\'ACP et de LoRA.',
  },
  {
    slug: 'optimiseurs-3d', title: 'La course des optimiseurs', theme: 'analyse', tech: '3D', flagship: true,
    summary: 'SGD, Momentum, Nesterov, RMSProp et Adam descendent la même surface : clique pour lâcher les billes.',
    chapters: ['ia-19', 'maths-m19', 'maths-m05b', 'ia-5', 'ia-18'],
    predict: 'Sur la vallée étroite (Rosenbrock), qui arrive en premier près du minimum : SGD ou Adam ? Et pourquoi Momentum dépasse-t-il le fond ?',
    observe: [
      'Sur la cuvette allongée, SGD zigzague d\'une paroi à l\'autre : le pas critique est 2/λmax.',
      'Augmente le learning rate de SGD jusqu\'à la divergence : la bille s\'échappe de la surface.',
      'Momentum prend de l\'élan et dépasse le fond avant d\'y revenir ; Nesterov freine plus tôt.',
      'Sur la selle, une bille posée exactement sur la crête reste bloquée : un peu de bruit (SGD stochastique) la libère.',
      'Adam normalise le pas de chaque coordonnée : il avance à la même vitesse dans la direction raide et dans la direction plate.',
    ],
    explain: 'Tous partent du gradient $\\nabla f(\\mathbf{w})$. **SGD** : $\\mathbf{w} \\leftarrow \\mathbf{w} - \\eta\\nabla f$. **Momentum** accumule une vitesse $\\mathbf{v} \\leftarrow \\beta\\mathbf{v} + \\nabla f$. **RMSProp** divise chaque coordonnée par la racine d\'une moyenne mobile des carrés du gradient. **Adam** combine les deux, avec une correction du biais des premiers pas : $\\hat{\\mathbf{m}} = \\mathbf{m}/(1 - \\beta_1^t)$, $\\hat{\\mathbf{v}} = \\mathbf{v}/(1 - \\beta_2^t)$, $\\mathbf{w} \\leftarrow \\mathbf{w} - \\eta\\,\\hat{\\mathbf{m}}/(\\sqrt{\\hat{\\mathbf{v}}} + \\varepsilon)$.',
  },
  {
    slug: 'galton-3d', title: 'La planche de Galton', theme: 'probas', tech: 'Simulation', flagship: true,
    summary: 'Des billes rebondissent sur des clous : la binomiale apparaît, puis la courbe en cloche du théorème central limite.',
    chapters: ['maths-m02b', 'maths-m02c', 'maths-r8', 'ia-2', 'ia-3'],
    predict: 'Avec 12 rangées de clous et p = 0,5, dans quelle case tombent le plus de billes ? Quelle proportion finit dans les deux cases extrêmes ?',
    observe: [
      'Chaque bille fait n choix gauche/droite indépendants : sa case finale suit une loi binomiale B(n, p).',
      'Penche la planche (p ≠ 0,5) : la cloche se décale de n·p, sans changer beaucoup de forme.',
      'Plus il y a de rangées, plus l\'histogramme normalisé colle à la gaussienne de moyenne np et de variance np(1 − p).',
      'Avec peu de billes, l\'histogramme est irrégulier ; l\'écart à la loi théorique diminue comme 1/√N.',
    ],
    explain: 'La case d\'arrivée est la somme de $n$ variables de Bernoulli indépendantes : $K \\sim \\mathcal{B}(n, p)$, $P(K = k) = \\binom{n}{k}p^k(1-p)^{n-k}$, $\\mathbb{E}[K] = np$, $\\mathrm{Var}(K) = np(1-p)$. Le **théorème central limite** dit que $(K - np)/\\sqrt{np(1-p)}$ tend vers la loi normale $\\mathcal{N}(0, 1)$ quand $n$ grandit.',
  },
  {
    slug: 'astuce-noyau', title: 'L\'astuce du noyau en 3D', theme: 'ml', tech: '3D', flagship: true,
    summary: 'Deux classes en cercles concentriques ne sont pas séparables par une droite ; soulevées en 3D, un plan les sépare.',
    chapters: ['maths-m13b', 'maths-m10', 'ia-13', 'ia-10'],
    predict: 'Pour des points en cercles concentriques, quelle troisième coordonnée faut-il ajouter pour qu\'un plan horizontal sépare les deux classes ?',
    observe: [
      'Monte le curseur « soulever » : les points s\'élèvent sur le paraboloïde z = x² + y².',
      'Le plan horizontal coupe le paraboloïde selon un cercle : c\'est la frontière, revue dans le plan de départ.',
      'Avec les données « XOR », c\'est z = x·y qui sépare : chaque jeu de données a son relèvement.',
      'Bouge la hauteur du plan : la frontière circulaire grandit ou rétrécit, l\'erreur change.',
    ],
    explain: 'Un classifieur linéaire sépare par un hyperplan. En envoyant $\\mathbf{x} \\mapsto \\varphi(\\mathbf{x}) = (x_1, x_2, x_1^2 + x_2^2)$, un plan $z = c$ de l\'espace relevé correspond au cercle $x_1^2 + x_2^2 = c$ du plan. Le **noyau** $k(\\mathbf{x}, \\mathbf{y}) = \\varphi(\\mathbf{x})\\cdot\\varphi(\\mathbf{y})$ permet à un SVM de travailler dans l\'espace relevé sans jamais calculer $\\varphi$ (noyau polynomial, noyau gaussien de dimension infinie).',
  },
  {
    slug: 'playground', title: 'Entraîner un réseau en direct', theme: 'reseaux', tech: 'ML en direct', flagship: true,
    summary: 'Un MLP entraîné dans ton navigateur par rétropropagation : choisis les données, les couches, l\'activation et l\'optimiseur.',
    chapters: ['ia-16', 'ia-17', 'ia-18', 'ia-19', 'ia-20', 'ia-9', 'maths-m16', 'maths-m19'],
    predict: 'Sur la spirale, un réseau sans couche cachée peut-il dépasser 60 % de précision ? Combien de neurones cachés faut-il à ton avis ?',
    observe: [
      'Sans couche cachée, la frontière est une droite, quelle que soit la durée de l\'entraînement.',
      'Avec ReLU, la frontière est faite de morceaux de droites ; avec tanh, elle est lisse.',
      'Un learning rate trop grand fait osciller la loss ; trop petit, elle stagne sur un plateau.',
      'Ajoute du bruit et beaucoup de neurones : la loss d\'entraînement continue de baisser, celle de validation remonte (overfitting).',
      'La régularisation L2 adoucit la frontière et resserre l\'écart entre entraînement et validation.',
    ],
    explain: 'Le réseau calcule $\\mathbf{z}^{(\\ell)} = \\mathbf{a}^{(\\ell-1)}\\mathbf{W}^{(\\ell)} + \\mathbf{b}^{(\\ell)}$, $\\mathbf{a}^{(\\ell)} = f(\\mathbf{z}^{(\\ell)})$, et une sigmoïde en sortie. La loss est la cross-entropy binaire. La rétropropagation calcule tous les gradients en une passe arrière : $d\\mathbf{W} = \\mathbf{A}^\\top\\boldsymbol{\\Delta}$, $\\boldsymbol{\\Delta}_{\\text{avant}} = (\\boldsymbol{\\Delta}\\mathbf{W}^\\top) \\odot f\'(\\mathbf{Z})$. Tout est codé ici en TypeScript, sans bibliothèque, comme ton `mylearn` en NumPy.',
  },
  {
    slug: 'retropropagation', title: 'La rétropropagation sur un graphe de calcul', theme: 'reseaux', tech: '2D', flagship: true,
    summary: 'Un neurone, sa loss, et le graphe de calcul : la passe avant en bleu, la passe arrière en orange, nœud par nœud.',
    chapters: ['ia-18', 'maths-m18', 'maths-m17', 'ia-17', 'ia-0b'],
    predict: 'Pour L = (σ(w·x + b) − y)², si x = 0, que vaut ∂L/∂w ? Et si la sigmoïde est saturée (z = 8) ?',
    observe: [
      'La passe avant calcule les valeurs de gauche à droite ; la passe arrière part de ∂L/∂L = 1 et remonte.',
      'Chaque nœud multiplie le gradient qui arrive par sa dérivée locale : c\'est la règle de la chaîne.',
      'Mets x = 0 : le gradient de w s\'annule, celui de b non.',
      'Monte w pour saturer la sigmoïde : σ\'(z) ≈ 0 et tous les gradients en amont s\'éteignent.',
      'Fais un pas de descente : la loss baisse, et le graphe se recalcule.',
    ],
    explain: 'Le graphe découpe le calcul en opérations élémentaires. La **passe avant** évalue chaque nœud. La **passe arrière** calcule l\'**adjoint** $\\bar{u} = \\partial L / \\partial u$ de chaque nœud, de la sortie vers les entrées : $\\bar{u} = \\sum_{u \\to w} \\bar{w}\\,\\frac{\\partial w}{\\partial u}$. Pour un neurone : $\\frac{\\partial L}{\\partial w} = 2(\\hat{y} - y)\\,\\sigma\'(z)\\,x$. C\'est exactement ce que fait la classe `Value` de ton micro-autograd.',
  },
  {
    slug: 'diffusion', title: 'La diffusion : du bruit à la forme', theme: 'generatif', tech: 'Simulation', flagship: true,
    summary: 'Des milliers de particules sont bruitées pas à pas, puis le processus inverse reconstruit la forme, avec le débruiteur optimal exact.',
    chapters: ['ia-b5', 'maths-mb5', 'maths-m25a', 'ia-25'],
    predict: 'À la fin du bruitage (t = T), à quoi ressemble le nuage, quelle que soit la forme de départ ? Le processus inverse redonne-t-il les mêmes points ?',
    observe: [
      'Le bruitage avant transforme n\'importe quelle forme en une gaussienne standard : le point de départ est oublié.',
      'Le processus inverse part de bruit pur et reconstruit une forme, mais pas les mêmes points.',
      'Les premiers pas inverses décident de la position grossière, les derniers des détails.',
      'Mode « DDIM » (déterministe) : le même bruit de départ donne toujours le même résultat.',
      'Avec peu de pas inverses, la forme est floue : chaque pas doit faire trop de chemin.',
    ],
    explain: 'Le bruitage suit $\\mathbf{x}_t = \\sqrt{\\bar{\\alpha}_t}\\,\\mathbf{x}_0 + \\sqrt{1 - \\bar{\\alpha}_t}\\,\\boldsymbol{\\varepsilon}$. Un DDPM apprend un réseau qui prédit $\\boldsymbol{\\varepsilon}$. Ici, les données sont un nuage de points connu : le débruiteur optimal $\\mathbb{E}[\\mathbf{x}_0 \\mid \\mathbf{x}_t]$ se calcule exactement (une moyenne des points pondérée par un softmax des distances), ce qui montre la dynamique idéale qu\'un réseau cherche à imiter. Pas inverse : $\\mathbf{x}_{t-1} = \\frac{1}{\\sqrt{\\alpha_t}}\\big(\\mathbf{x}_t - \\frac{\\beta_t}{\\sqrt{1 - \\bar{\\alpha}_t}}\\hat{\\boldsymbol{\\varepsilon}}\\big) + \\sigma_t\\mathbf{z}$.',
  },
  {
    slug: 'cnn-cifar', title: 'Ton CNN CIFAR-10 dans le navigateur', theme: 'archi', tech: 'ML en direct', flagship: true,
    summary: 'Le modèle livré au mini-projet MP5 (85,8 % en validation) classe tes images ; ses cartes d\'activation s\'empilent en 3D.',
    chapters: ['ia-21', 'ia-24', 'ia-23', 'maths-m21', 'ia-b6'],
    predict: 'Une photo de chat en gros plan, recadrée en 32 × 32 pixels : le modèle dira-t-il « cat » ? Avec quelle confiance ?',
    observe: [
      'Les filtres de la première couche réagissent aux bords et aux couleurs ; les couches profondes, à des motifs plus grands.',
      'Chaque pooling divise la taille des cartes par deux et double leur nombre : 32 × 32 × 16, puis 16 × 16 × 32, puis 8 × 8 × 64.',
      'Retourne l\'image horizontalement : la prédiction change peu (le modèle a été entraîné avec ce retournement).',
      'Ajoute du bruit : la confiance baisse avant que la classe ne change.',
      'Une image hors des 10 classes reçoit quand même une classe, parfois avec une forte confiance.',
    ],
    explain: 'Le modèle est le VGG miniature du mini-projet 5 : trois blocs (convolution 3 × 3, normalisation par batch, ReLU, deux fois, puis max-pooling), largeurs 16, 32 et 64, puis une couche linéaire vers les 10 classes. Une convolution calcule $y_{i,j} = \\sum_{u,v,c} K_{u,v,c}\\,x_{i+u,\\,j+v,\\,c} + b$ : le même petit noyau glisse sur toute l\'image (équivariance par translation). Les poids sont ceux de `model.pt`, convertis, et le calcul est fait ici en JavaScript.',
  },
  {
    slug: 'embeddings-3d', title: 'La galaxie des mots', theme: 'llm', tech: '3D', flagship: true,
    summary: 'Des embeddings appris sur « Le Tour du monde en quatre-vingts jours » par cooccurrences, PMI et SVD, projetés en 3D.',
    chapters: ['ia-b2', 'maths-mb2', 'maths-m12d', 'ia-b3'],
    predict: 'Quels mots se trouveront près de « Fogg » ? Et près de « navire » ?',
    observe: [
      'Les noms de personnages se regroupent, les lieux aussi : leur contexte est semblable.',
      'Clique un mot : ses voisins les plus proches (cosinus) s\'allument.',
      'Les mots grammaticaux très fréquents sont retirés : sinon ils écrasent tout.',
      'La projection en 3D perd de l\'information : deux mots proches en 3D peuvent être éloignés en dimension 50.',
    ],
    explain: 'On compte les cooccurrences de mots dans une fenêtre, on les transforme en **PMI positive** $\\mathrm{PPMI}(w, c) = \\max\\big(0, \\log\\frac{P(w, c)}{P(w)P(c)}\\big)$, puis on garde les 50 premières composantes de la SVD de la matrice : chaque mot devient un vecteur. La similarité est le cosinus $\\frac{\\mathbf{u}\\cdot\\mathbf{v}}{\\lVert\\mathbf{u}\\rVert\\lVert\\mathbf{v}\\rVert}$. La vue 3D est une ACP de ces vecteurs. C\'est la version « comptage » de word2vec (Levy et Goldberg, 2014).',
  },
];

export const labBySlug = new Map(labs.map((l) => [l.slug, l]));
export const labsFor = (chapterKey: string) => labs.filter((l) => l.chapters.includes(chapterKey));
