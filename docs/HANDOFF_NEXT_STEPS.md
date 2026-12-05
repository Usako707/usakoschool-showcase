# Handoff - UsakoSchool (Etat + Suite)

## Decision produit (2026-10-05)

Packs prefait du catalogue: immuables pour tout le monde. Quand une maitresse fait une premiere vraie modification dans l'atelier (mot, image, parametres), l'app cree sa copie personnelle dans Mes packs, avec le changement deja applique, puis elle continue sur cette copie. Pas de bouton « Personnaliser » separe. Le prefait d'origine ne change pas. Detail: `docs/HYBRID_PACKS_V1_SPEC.md` section 11.

## Etat actuel (fait)

- Bonus mission integre dans les 3 jeux:
  - `coloriage-mystere`
  - `atelier-potions`
  - `attrape-bonne-reponse`
- Carte resultat commune amelioree:
  - pastille `Bonus mission inclus`
  - animation douce (pulse + shine), avec respect `prefers-reduced-motion`
- Royaume:
  - missions de classe chargees en liste
  - statuts plus clairs (a faire, en cours, en retard, terminee)
- Espace maitresse > Missions:
  - sous-vue `Missions` + `Progression classe`
  - suivi par classe et par eleve
  - affichage des bonus distribues (etoiles/pieces)
  - details mission enrichis (statut detaille et bonus par eleve)
  - export `CSV` depuis `Progression classe`
  - export `PDF` en telechargement direct (fichier .pdf)
  - filtres eleves dans `Progression classe` (recherche + statut)
  - pagination des eleves par classe dans `Progression classe`
- Style:
  - boutons actifs de segments en texte blanc (lisibilite corrigee)
  - passe QA mobile/tablette sur `Missions de classe`:
    - filtres adaptatifs (grille auto)
    - actions/pagination plus tactiles (boutons pleine largeur en petit ecran)
    - checkbox plus cliquable
    - retour a la ligne des textes longs eleve/mission
  - libelles mission harmonises (`mission terminee` dans le suivi)
  - libelles harmonises sur les ecrans maitresse:
    - `Classes et groupes`
    - `Tableau de bord maitresse`
    - `Ressources pedagogiques`
  - QA responsive complementaire:
    - filtres du dashboard en grille adaptative
    - boutons d'action dashboard plus lisibles sur mobile
    - vue `Gerer les classes` en 1 colonne tablette / 2 colonnes desktop large
  - QA fluidite/tactile des 3 jeux:
    - `coloriage-mystere`: interaction canvas en `pointer` (tap mobile plus fiable)
    - `attrape-bonne-reponse`: reset des controles au `blur` / `visibilitychange` (evite directions bloquees)
    - cibles tactiles agrandies sur mobile (boutons arcade + actions de modale en pleine largeur)
    - `touch-action: manipulation` etendu aux boutons d'action principaux
    - popups de lancement harmonisees sur les 3 jeux:
      - scroll auto vers la popup a l'ouverture
      - ordre des boutons: `Oui, lancer` puis `Annuler`
      - scroll auto retour vers la zone de jeu apres confirmation
      - ancre de scroll recentree au milieu de l'ecran (offset anti-menu flottant)
      - helper de centrage factorise dans `lib/ui/scroll.ts` (plus maintenable)
    - layout mobile optimise:
      - `coloriage-mystere`: palette rapprochee (entre choix parcours et grille)
      - `atelier-potions`: question/reponses remontees avant la zone de jeu
      - `attrape-bonne-reponse`: controle tactile revu (direction + saut assiste) avec validation plateforme plus permissive
      - `attrape-bonne-reponse`: mode `sauts assistes` (option 1) pour mobile+desktop:
        - deplacement classique gauche/droite (clavier, boutons, ou glisse tactile)
        - saut intelligent vers la plateforme la plus proche dans la direction choisie
        - enchainement automatique d'un 2e saut si la plateforme cible est trop haute
        - detection tactile du saut rendue plus reactive (seuil geste plus bas + fallback au relachement + bouton `Saut` avec fallback `touchstart`)
      - `attrape-bonne-reponse`: panneau de reponses conserve en repere visuel (non-cliquable)
  - mini alertes pedagogiques dans `Missions > Progression classe`:
    - detection des eleves prioritaires (retard >= 2 missions)
    - alertes "a surveiller" (retard + missions en cours, ou taux de validation bas)
    - actions conseillees directement affichables pour pilotage rapide
    - bouton direct `Creer une mission de rattrapage` avec formulaire pre-rempli
- Dev local:
  - script `npm run dev:phone` pour exposer l'app en LAN (`0.0.0.0:3000`)
  - script `npm run share:phone` (localtunnel) en fallback si acces LAN bloque

## APIs ajoutees / modifiees

- Ajoute:
  - `GET /api/teacher/missions/progress`
- Modifie:
  - `GET /api/teacher/missions/:missionId` (retourne aussi bonus + statut detaille)
  - `GET /api/students/missions/active` (multi-missions + statut enrichi)
  - `POST /api/games/*/session` (retourne bonus mission quand mission validee)

## Verification technique

- `npm run -s typecheck` OK
- `npm run -s lint` OK
- Recette API de bout en bout executee le `2026-02-11`:
  - auth maitresse (`register/login/me`) OK
  - creation classe/profil + affectation membre OK
  - creation missions (retard + en cours) OK
  - sauvegarde session jeu + completion mission + bonus OK
  - progression classe + donnees d'alertes (retard >= 2) OK
  - exports dashboard CSV/PDF (headers attachment + contenu) OK
  - donnees de recette nettoyees apres verification

## Prochaines etapes conseillees

1. QA fonctionnelle mobile/tablette (reste):
   - valider les autres ecrans hors `Missions de classe` et hors jeux
   - test reel sur telephone (LAN ou tunnel), surtout pour les perfs canvas
2. Eventuel:
   - affiner les regles d'alerte (seuils adaptatifs par niveau/age)

## Notes environnement

- Le duo Windows + WSL est pris en compte.
- Si `next` est introuvable sous Windows, lancer `npm install` depuis PowerShell Windows dans le projet.

## Commandes utiles

```bash
npm install
npm run prisma:generate
npm run prisma:push
npm run dev
npm run -s typecheck
npm run -s lint
```

## Ou reprendre dans une nouvelle fenetre

- Fork d'un pack prefait (copie a la premiere modification):
  - `lib/packs/catalogue-fork.ts`
  - mutations `app/api/teacher/packs/` (pack, items, images)
  - atelier `app/(public)/teacher/packs/page.tsx`
- Front principal:
  - `app/(public)/teacher/missions/page.tsx`
- API progression:
  - `app/api/teacher/missions/progress/route.ts`
- API detail mission:
  - `app/api/teacher/missions/[missionId]/route.ts`
- Carte resultat:
  - `components/games/game-result-card.tsx`
  - styles dans `app/globals.css`
