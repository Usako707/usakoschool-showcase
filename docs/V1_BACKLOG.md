# V1 : Carnet de bord (recentrage produit maîtresses)

Objectif : version vendable = packs imprimables personnalisables + forum.
Première cliente payante = le jalon. (50 €/an évoqué par les maîtresses.)

## 🐛 Polish / bugs repérés en test (19/07/2026)

- [ ] **PDF packs : placement des textes dans les vignettes à revoir** (cartes/memory, repéré par Usako au premier test)
- [ ] Style PDF « grimoire fantasy » (Reliques lexicales, rituels…) : prévoir une variante sobre/neutre pour les maîtresses qui préfèrent classique
- [ ] Lint pré-existant : 8 warnings/erreurs (forum pdf-viewer setState, apostrophes admin/teacher, deps hooks). Jour de ménage.

## 🚧 Chantiers V1 (ordre conseillé)

1. [ ] **Matières dans les packs/ressources** : anciens enums `Addition/Soustraction…` encore présents côté Resource. Aligner sur Vocabulaire/Mathématiques/Écriture
2. [ ] **Templates PDF par matière** : maths (fiches opérations) + écriture (graphisme/traçage). Le moteur cartes/memory existe déjà
3. [ ] **Banque d'illustrations modernes** (l'arme secrète) : 2-3 thèmes complets (corps humain, jardin, émotions). Style cohérent, moderne, kawaii-doux
4. [x] ~~UI packs : simplifier le parcours création~~ → refonte 2 vues Collection/Atelier faite le 19/07
5. [ ] Génération d'images IA (Phase B de la spec HYBRID_PACKS). Après la 1re vente, pas avant

## ✅ Fait

- [x] 19/07 : **Packs refondus en 2 vues Collection / Atelier** (bouton Nouveau pack replié, grille de packs, barre retour, Paramètres repliés, export PDF déplacé en fin de parcours)
- [x] 19/07 : Ressources. Drag&drop visible, aperçu fichier sélectionné + croix, aperçu image/PDF en modale (avant upload, avant téléchargement, avant modification/suppression) + route `/preview` sans comptage
- [x] 19/07 : Packs. Upload d'image direct au choix du fichier (plus de bouton "Utiliser cette image")
- [x] 19/07 : élagage gamification enfant (−21 659 lignes), typecheck vert, push GitHub (`736483f`)
- [x] 19/07 : compte admin + seed matières (`scripts/create-admin.mjs`, `scripts/seed-subjects.mjs`)
- [x] 19/07 : fix bug forum pré-existant (categoryId manquant à la création de sujet)
