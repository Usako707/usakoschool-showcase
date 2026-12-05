# Cahier des charges des maîtresses (19/07/2026)

Recueilli en vrai : les maîtresses de l'école sont venues chez Usako avec des **feuilles-exemples**. Source de vérité produit.

## A. Formats déjà présents sur Apprentilangue (à reproduire, en mieux)

| Format | Notes | Statut moteur |
|---|---|---|
| Dobble | cartes rondes à symboles communs | ✅ fait |
| Loto | grille + jetons image/mot | ⏳ template à faire |
| Grandes cartes "pastilles couleur" | Nom / Verbe / Adjectif (code couleur grammaire) | ⏳ nouveau modèle |
| Exercice "barrer l'intrus" | en image ET en mot (demande +) | ⏳ nouveau modèle |
| Exercice "compléter les séries" | | ⏳ nouveau modèle |
| Homophones (même prononciation) | | ⏳ nouveau modèle |
| Contraires | | ⏳ nouveau modèle |
| "Nommer ce qu'il y a sur l'image" | | ⏳ proche du vocab |
| Jeu de l'oie | parcours 14 cases, sans échelles | ⏳ template à faire |
| Devinettes | ex : "c'est une plante au fond de la mer" | ⏳ champ "devinette" sur item |
| Jeu des familles | cartes à familles | ⏳ template à faire |
| Jeu de Kim | mémoriser des cartes, une disparaît | ⏳ template (proche cartes) |
| Tableaux d'évaluation | | ⏳ nouveau modèle |

## B. Ce qu'elles veulent EN PLUS (les différenciateurs vs Apprentilangue)

- **Trombinoscope → carte porte-manteau** : grande carte avec le **Prénom** (nom optionnel) pour chaque élève.
- **Fiches de mots féminin ↔ masculin**.
- **Verbes conjugués** sur fiche (pas toujours à l'infinitif).
- **RÈGLE GLOBALE** : dans TOUTES les fiches du site, les phrases commencent par une **majuscule** et finissent par un **point**.
- **"Intrus" en image ET en mot** (double mode).
- **Jeux à télécharger avec images à coller**.
- **Thèmes prêts à télécharger** : animaux, météo, couleurs, chiffres, émotions, **et personnalisables**.
  - Décision Usako, 2026-10-05 : un préfait reste immuable pour tout le monde. La personnalisation se fait par copie à la première modification (mot, image, paramètres), sans bouton « Personnaliser » avant. La copie (titre « ma version », lien vers le préfait) va dans Mes packs. La suite s'édite sur cette copie. Voir `docs/HYBRID_PACKS_V1_SPEC.md` section 11.
- **Exercices de calcul** simple (et plus complexes : pas que de la maternelle).
- **Exercices d'écriture** (graphisme / traçage).
- **Exercices de dénombrement** : ex. 3 pommes dessinées + des mains qui font des nombres à côté, entourer la bonne réponse.
- **Coloriages mystères** math / mot / couleur / chiffre (Usako sait déjà faire : moteur des anciens jeux archivés).

## C. Analyse par effort (clé de séquencement)

### Groupe 1 : "1 pack → N formats" (RÉUTILISE le moteur existant, CHEAP)
Tous alimentés par le même item (image + mot), juste une mise en page différente :
- ✅ Cartes vocabulaire, ✅ Memory, ✅ Dobble, ✅ **Loto** (planches 3×2 + jetons à découper, 19/07)
- ⏳ Jeu des familles, Jeu de l'oie, Jeu de Kim, "Nommer l'image"
→ Chaque nouveau format = un renderer PDF de plus. Gros multiplicateur de valeur pour peu de code.

### Groupe 2 : Nouveaux modèles d'item (VRAI travail, matière par matière)
- Grammaire (Nom/Verbe/Adjectif + couleurs), féminin/masculin, verbes conjugués
- Exercices : intrus, séries, contraires, homophones, devinettes
- Maths : calcul, dénombrement
- Écriture : graphisme / traçage
- Tableaux d'évaluation

### Groupe 3 : Contenu / illustrations (l'arme secrète, pas du code)
- Thèmes prêts : animaux, météo, couleurs, chiffres, émotions (banque d'images modernes)
- Jeux "images à coller"

### Groupe 4 : Petits fixes transverses à fort impact
- [x] Règle "majuscule + point". Appliquée aux indices des cartes packs (`toSentenceCase`) + le trombi formatait déjà ses phrases. À étendre aux futurs champs "phrase" (devinettes) quand ils existeront.
- [x] Trombinoscope : **étiquettes porte-manteau** (1 grande carte/élève, prénom auto-ajusté + photo optionnelle, 4/page). ⚠️ Prénom seul pour l'instant. Le champ **nom** (optionnel) reste à ajouter (petit).

## D. Reco de tranche V1 vendable (à valider avec Usako)

Objectif : la plus petite tranche qui déclenche la 1re maîtresse payante (50 €/an).
1. Groupe 4 (les 2 petits fixes) : crédibilité immédiate, effort minime.
2. Groupe 1 : ajouter 2-3 formats imprimables (Loto + Jeu des familles + Jeu de l'oie). Beaucoup de valeur, peu de code, car même moteur.
3. Groupe 3 : 2-3 thèmes prêts illustrés (animaux, couleurs, émotions), le "prêt à l'emploi" qui séduit.
→ Déjà : vocabulaire + multi-formats + thèmes prêts + perso + forum = écrase Apprentilangue, et c'est **vendable**.
4. PUIS, avec les premiers revenus + retours : Groupe 2 (maths, écriture, grammaire, exercices), une matière à la fois.
