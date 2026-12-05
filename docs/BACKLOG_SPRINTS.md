# Usako School - Backlog V1 (Next.js)

## Sprint 0 - Fondations (1 semaine)
Objectif: poser le socle projet.

1. Initialiser projet Next.js + TypeScript + ESLint + Prettier.
2. Mettre en place architecture dossiers:
- `app/`
- `components/`
- `features/games/`
- `features/rewards/`
- `features/teacher/`
- `lib/`
3. Integrer theme global fantasy (tokens couleur, typo, spacing).
4. Setup MySQL + migrations initiales.
5. Setup auth de base (inscription/connexion).

Definition of done:
- Projet lance en local sans erreur.
- Auth fonctionne (signup/login/logout).
- Base connectee avec migrations versionnees.

## Sprint 1 - Parcours enfant et progression (1 semaine)
Objectif: boucle enfant complete hors gameplay detaille.

1. Creation/selection profil enfant.
2. Ecran Carte du Royaume (hub des jeux).
3. Systeme etoiles/pieces (modeles + API + UI HUD).
4. Ecran resultat standard reutilisable.
5. Tracking basique des sessions.

Definition of done:
- Un enfant peut lancer une activite, terminer, gagner etoiles/pieces.
- Les donnees persistent en DB.

## Sprint 2 - Jeu 1 Coloriage Mystere (1 semaine)
Objectif: premier jeu pedagogique complet.

1. Moteur Canvas 2D pour zones interactives.
2. Banque operations par niveau (Maternelle et Élémentaire).
3. Mapping resultat -> couleur.
4. Feedback immediat + indice simple.
5. Sauvegarde score/session.

Definition of done:
- Jeu jouable mobile et desktop.
- Recompenses attribuees correctement.

## Sprint 3 - Jeu 2 Atelier des Potions (1 semaine)
Objectif: jeu concret pour parcours Maternelle/CP.

1. Scene Phaser objets (potions/ingredients).
2. Animations entree/sortie d'objets.
3. QCM 3 reponses tactiles.
4. Difficultes progressives (1-5 puis 1-10).
5. Adaptation auto (4/5 succes => +1 niveau; echecs repetes => -1).

Definition of done:
- Gameplay court et fluide.
- Niveau s'ajuste selon performance.

## Sprint 4 - Jeu 3 Attrape la Bonne Reponse (1 semaine)
Objectif: mini-jeu action pedagogique.

1. Scene Phaser plateforme simple.
2. Controles tactiles + clavier.
3. Generation des cibles reponses.
4. Timer de manche + scoring.
5. Integration recompenses.

Definition of done:
- Jeu stable sur tablette/mobile.
- Core loop fun sur sessions 30-60 secondes.

## Sprint 5 - Espace Maitresse (1 semaine)
Objectif: livrer la partie enseignant utile.

1. Role gating (compte obligatoire).
2. Liste ressources avec filtres niveau/matiere/theme.
3. Telechargement fichier + historique.
4. UI dashboard simple.
5. Journalisation de telechargements.

Definition of done:
- Une maitresse connectee peut filtrer et telecharger des PDFs.
- Les telechargements sont traces.

## Sprint 6 - Finition V1 (1 semaine)
Objectif: stabiliser et preparer release.

1. QA fonctionnelle cross-device.
2. Ajustements ergonomie mobile-first.
3. Optimisation performances (jeu + images).
4. Equilibrage recompenses et difficulte.
5. Instrumentation KPI V1.

Definition of done:
- V1 deployable.
- Zero bug bloquant connu.
- Parcours Maternelle et Élémentaire validables bout en bout.
