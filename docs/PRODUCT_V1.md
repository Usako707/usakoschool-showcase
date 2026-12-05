# Usako School - Product V1 (Next.js)

## 1. Vision
Créer une plateforme web éducative fantasy, mobile-first, qui aide les enfants a apprendre en jouant.

- Cible principale: Parcours Élémentaire (8-9 ans, CE1-CE2)
- Cible secondaire: Parcours Maternelle (5-6 ans, maternelle/CP)
- Session ideale: 10 minutes
- Progression: etoiles + pieces + badges

## 2. Objectifs V1
1. Livrer 3 mini-jeux educatifs:
- Coloriage Mystere (Canvas)
- Atelier des Potions (Phaser)
- Attrape la Bonne Reponse (Phaser)
2. Lancer un espace Maitresse avec compte obligatoire et ressources telechargeables.
3. Sauvegarder progression et recompenses en base MySQL.

## 3. Parcours pedagogiques

### 3.1 Parcours Petits Aventuriers (Maternelle)
- Nombres 1 a 10
- Additions/soustractions concretes et visuelles
- Zero texte complexe
- Audio/animation pour guider

### 3.2 Parcours Apprentis Mages (Élémentaire)
- Additions et soustractions
- Multiplications jusqu'a 6 en V1
- Multiplications jusqu'a 10 en version finale

## 4. Jeux V1

### 4.1 Coloriage Mystere (Canvas 2D)
- Une zone du dessin contient une operation
- L'enfant choisit la bonne couleur selon le resultat
- Feedback instantane: bon/mauvais + correction douce

### 4.2 Atelier des Potions (Phaser)
- Exemple: 3 potions - 1 potion
- Animation: on voit les objets puis 1 disparait
- L'enfant choisit la bonne reponse (3 options)
- Difficultes progressives:
- Niveau 1: 1-5
- Niveau 2: 1-10
- Niveau 3: distracteurs proches + rythme plus rapide

### 4.3 Attrape la Bonne Reponse (Phaser)
- Le joueur se deplace/saut pour toucher la bonne reponse
- Commandes tactiles mobiles + clavier PC
- Manche courte (30-60 sec)

## 5. Progression et recompenses
- 0 a 3 etoiles par activite
- Pieces gagnees a chaque reussite
- Badge tous les 10 defis reussis
- Deblocage cosmetique: stickers, avatars, skins

### 5.1 Adaptation automatique de difficulte
- Si 4/5 dernieres reponses correctes: +1 niveau
- Si erreurs repetees: -1 niveau + aide visuelle
- Jamais de nombres negatifs sur le parcours Maternelle (5-6 ans)

## 6. Espace Maitresse (compte obligatoire)
- Inscription/connexion obligatoire
- Bibliotheque de ressources PDF
- Filtres: niveau, matiere, theme
- Telechargement + historique basique
- Packs prefait du catalogue: immuables pour tout le monde. Premiere modification = copie personnelle dans Mes packs (decision 2026-10-05, `docs/HYBRID_PACKS_V1_SPEC.md` section 11).

## 7. Stack technique
- Front: Next.js (App Router) + React + TypeScript
- UI: composants React, design mobile-first
- Jeux:
- Canvas 2D pour coloriage/exercices visuels
- Phaser 3 pour mini-jeux dynamiques
- Back: API Next.js ou Node API dediee
- DB: MySQL 8
- Auth: email/mot de passe, role-based access (teacher/parent/admin)

## 8. KPIs V1 (simples)
- Taux de completion d'une session 10 min
- Taux de reponse correcte par tranche d'age
- Nombre moyen de sessions/semaine par enfant
- Nombre de telechargements ressources cote Maitresse

## 9. Hors scope V1
- Multijoueur temps reel
- Marketplace avancee
- Editeur de contenu complet cote enseignante

Note 2026-10-05: la copie personnelle d'un pack prefait (fork a la premiere modification) est dans le perimetre. L'editeur complet, toutes matieres, reste hors de cette liste.
