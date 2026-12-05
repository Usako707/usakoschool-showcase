# Usako School - Spec Hybrid Packs V1

## 1. Why now
Le besoin classe est clair:
- Tous les eleves ne peuvent pas utiliser un ecran en meme temps.
- Il faut un mode papier + un mode jeu.
- Les visuels doivent etre plus qualitatifs que les banques anciennes.

Direction produit:
- Un seul contenu source (pack) doit alimenter:
1. Jeux en ligne.
2. Ressources imprimables.
3. Activites maison.

## 2. Product vision
Principe central: `1 pack pedagogique = plusieurs usages`.

Un pack contient:
- Niveau (Maternelle/CP/CE1/CE2/Mixte).
- Theme (ex: animaux, maison, emotions, sorciere fantasy).
- Liste de mots (ou paires visuelles) avec image, audio optionnel, consigne.

Le meme pack sert a:
- Jouer en numerique.
- Exporter des PDF imprimables.
- Faire du suivi pedagogique mot par mot.

## 3. Functional scope (V1 hybride)
### 3.1 Teacher side
1. Creer un pack.
2. Ajouter/editer les cartes du pack.
3. Charger image manuelle ou generer image IA en brouillon.
4. Valider visuels et publier.
5. Exporter un kit PDF imprimable.
6. Lancer les jeux derives du pack.
7. Personnaliser un pack prefait: la premiere modification cree une copie personnelle (section 11). Le catalogue reste inchange.

### 3.2 Student side
1. Jouer a des jeux derives du pack:
- Memory.
- Mots a relier.
- Domino lexical.
2. Voir progression simple:
- mots acquis.
- mots a revoir.

### 3.3 Printable side
Exports PDF automatiques:
- Cartes vocabulaire (image + mot).
- Memory papier (paires).
- Domino papier.
- Fiche tri/categorisation (niveau dependant).

## 4. AI image generation strategy
Objectif IA:
- Accelerer la creation visuelle.
- Garder une direction artistique coherente.

Regles V1:
1. Generation IA reservee aux comptes teacher/admin.
2. Generation cote serveur uniquement (jamais en client).
3. Workflow brouillon obligatoire:
- `draft_image` -> validation humaine -> `approved_image`.
4. Quotas:
- quota par pack.
- quota par utilisateur/jour.
5. Moderation:
- moderation prompt + resultat avant sauvegarde publiee.
6. Budget control:
- mode par defaut `low` ou `mini`.
- generation par lot limitee.

## 5. Data model proposal (new entities)
Entites metier proposees:
1. `LexiconPack`
- id, slug, title, level, theme, subject, status, createdBy.
2. `LexiconItem`
- id, packId, label, phonetic(optional), hint(optional), order.
3. `LexiconAsset`
- id, itemId, source(`upload|ai`), imageUrl, prompt(optional), status(`draft|approved|rejected`).
4. `PackPrintableExport`
- id, packId, templateType, pdfUrl, generatedAt, generatedBy.
5. `PackGameBinding`
- id, packId, gameCode, configJson.

Statuts pack:
- `draft`
- `review`
- `published`
- `archived`

## 6. Main UX flows
### 6.1 Create pack flow
1. Teacher cree metadata pack.
2. Teacher ajoute mots/cartes.
3. Teacher assigne image (upload ou IA).
4. Teacher valide contenu.
5. Teacher publie.

### 6.2 Print flow
1. Teacher ouvre pack publie.
2. Clique "Generer kit PDF".
3. API genere PDF.
4. Teacher telecharge.

### 6.3 Game flow
1. Student ouvre pack.
2. Choisit mini-jeu.
3. Session enregistree.
4. Resultat reintegre au suivi pack.

## 7. Security baseline
Upload/file rules (deja en place et a conserver):
1. Whitelist stricte formats.
2. Signature reelle + verification MIME.
3. Stockage prive hors `public`.
4. Telechargement force via API.
5. Taille limitee.

AI safety additions:
1. Rate limit generation.
2. Prompt guardrails.
3. Moderation automatique.
4. Journalisation des generations.
5. Soft delete des assets reject.

## 8. Release plan
### Phase A - Pack builder without AI
1. CRUD pack + items.
2. Upload image manuel.
3. Lancement jeux depuis pack.
4. Export PDF cartes + memory.

### Phase B - AI assist
1. Integration image generation (server side).
2. Variantes d'image par item.
3. Ecran validation brouillon -> publie.
4. Quotas + moderation + logs.

### Phase C - Pedagogical analytics
1. Suivi mot par mot.
2. Dashboard maitresse par pack.
3. Recommendations automatiques (mots a retravailler).

## 9. MVP acceptance criteria
1. Une maitresse cree un pack complet sans aide dev.
2. Le pack alimente au moins 3 jeux existants.
3. Le kit PDF se genere en 1 clic.
4. Les eleves peuvent travailler sans ecran (imprime) et avec ecran (jeux) sur le meme contenu.
5. Le pipeline fichier reste conforme a la politique securisee.

## 10. Product decisions to validate
1. Nombre de cartes minimum par pack:
- Option A: 6
- Option B: 10
- Option C: 12
2. IA par defaut:
- Option A: desactivee
- Option B: activee avec quota bas
3. Publication:
- Option A: immediate par teacher
- Option B: validation admin avant publication publique

## 11. Personnalisation des packs prefait (decision 2026-10-05)

Decision produit prise par Usako le 2026-10-05.

Les packs prefait du catalogue restent immuables pour tout le monde. Ouvrir un prefait, l'imprimer ou le feuilleter ne le modifie pas. Une maitresse ne change jamais l'original partage (suppression d'un mot ou d'une ligne, remplacement d'une image, reglages du pack, ajout d'un mot, etc.).

A la premiere vraie modification, l'application fait un fork:

1. Elle cree une copie personnelle du pack, avec cette modification deja appliquee.
2. Le titre rend la source claire. Suffixe « (ma version) », par exemple « Animaux (ma version) ». Si la maitresse a deja une copie avec ce titre, on numerote (« ma version 2 », etc.).
3. La copie garde un lien vers le pack source (`forkedFromPackId`) et une phrase dans la description: version personnelle du prefait, catalogue d'origine inchange.
4. L'atelier s'ouvre ensuite sur cette copie. Les modifications suivantes s'appliquent a la copie. Elles ne refont pas un fork.
5. La copie apparait dans Mes packs (`isReadyMade = false`, proprietaire = la maitresse, statut initial brouillon). Le prefait publie reste tel quel pour les autres classes.

Pas de bouton « Personnaliser » avant la premiere modification. Moins de friction pendant la consultation: on ouvre, on imprime, et la copie n'existe qu'au moment ou quelque chose change vraiment.

Ce qui ne fork pas:
- Generer ou previsualiser le PDF.
- Supprimer le pack. Une maitresse ne supprime pas un prefait depuis l'atelier (le catalogue commun doit rester disponible). Un compte admin peut encore le supprimer, pour la maintenance.

Perimetre V1: les actions d'edition deja presentes dans l'atelier (enregistrer un mot, supprimer un mot, ajouter un mot, remplacer ou retirer une image, enregistrer les parametres du pack).

