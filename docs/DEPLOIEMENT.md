# Déploiement - UsakoSchool

> Établi le 2 octobre 2026 à partir du code, pas des intentions.
> L'application n'est déployée nulle part à ce jour.

## 1. Ce que l'application exige

Ces quatre contraintes viennent du code et elles ne sont pas négociables.

| Contrainte | D'où elle vient |
|---|---|
| **Un serveur Node** qui tourne en permanence | Next.js 16 App Router avec routes API. Ce n'est pas un site statique. |
| **MySQL 8** | Prisma 6, `schema.prisma` |
| **Un disque persistant**, hors de la racine web | Les ressources uploadées sont écrites dans `PRIVATE_RESOURCE_ROOT` (`lib/resource-file-storage.ts`) |
| **ClamAV**, souhaitable mais optionnel | `app/api/teacher/resources/upload/route.ts` |

### Le disque est le point décisif

Les fichiers déposés par les maîtresses sont écrits **sur le disque du serveur**.
Un hébergement sans système de fichiers persistant les perdrait à chaque
redéploiement, et ne les partagerait pas entre deux instances.

## 2. ⛔ Vercel est exclu

C'est pourtant le réflexe pour du Next.js, et il ne marche pas ici :

- système de fichiers **éphémère** : les ressources uploadées disparaissent
- pas de binaire `clamscan` disponible
- MySQL devrait être hébergé ailleurs, donc deux fournisseurs au lieu d'un

## 3. Les options réelles

### Infomaniak (déjà en place pour PixelSecret)

Le candidat naturel : Usako a déjà un compte, l'hébergement est suisse, et MySQL
y est disponible.

⚠️ **À vérifier auprès du support, question précise :**

> « Mon offre permet-elle de faire tourner une application **Node.js** en
> permanence, avec un **disque persistant** accessible en écriture hors de la
> racine web, et puis-je y installer **ClamAV** ? »

Si la réponse est non sur l'offre actuelle, demander laquelle le permet.

### Un serveur managé ailleurs

Possible, mais avec une réserve qui compte :

⚠️ **Pas de VPS auto-administré.** En juin 2026, le serveur `usako.fr` a été
compromis par une porte dérobée entrée via une RCE Next.js, et il a fallu le
raser et le reconstruire. Un hébergement **managé**, où le fournisseur applique
les correctifs système, est nettement plus sûr ici. Voir la fiche
`incident_securite_usako_2026`.

## 4. Avant de déployer

### Bloquant

- [ ] **Changer `AUTH_SECRET`.** Le `.env` et le README contiennent encore
      `dev-only-secret-change-me`. Générer une valeur aléatoire longue et la
      garder hors du dépôt.
- [x] ~~**Lancer `npm run build` au moins une fois.**~~ Fait le 2 octobre 2026.
      Il **échouait** : `useSearchParams()` sans frontière Suspense sur
      `/forum/new`. Corrigé, le build passe. Voir la section 5.
- [ ] Définir `DATABASE_URL` vers la base de production.

### Recommandé

- [ ] `FILE_ANTIVIRUS_MODE=clamav` et `FILE_ANTIVIRUS_STRICT=1` une fois ClamAV
      installé. Sans ces variables, le scan est désactivé et les uploads passent
      sans contrôle antiviral.
- [ ] Sauvegarde du dossier des ressources privées **et** de la base. Les deux,
      séparément. Le piège est connu : sur PixelSecret, les images et la base
      n'étaient pas dans Git et il y a eu sept semaines de trou.

### Données personnelles, avant les premières maîtresses

Les prénoms d'élèves sont stockés (`StudentProfile.displayName`). Voir
`PRODUCT_V1.md`, section 5.3 :

```
une politique de confidentialite    qui dit quoi, pourquoi, combien de temps
une duree de conservation           purge en fin d'annee scolaire, par exemple
la question de la sous-traitance    l'ecole est responsable, toi prestataire
```

## 5. Ce qui est déjà vérifié

✅ **`npm run build` passe** (2 octobre 2026), après un correctif.

Il échouait au premier essai, et c'est exactement le piège du mode développement :

```
useSearchParams() should be wrapped in a suspense boundary
at page "/forum/new"
```

`next dev` l'acceptait sans rien dire, `next build` refusait de prérendre la
page. Corrigé en enveloppant le composant dans une frontière `<Suspense>`.

➡️ **La leçon vaut pour la suite : voir les changements en direct dans le
navigateur ne prouve rien du déploiement.** Relancer `npm run build` avant
chaque mise en ligne.

⚠️ Avertissement non bloquant relevé au passage : *« The "middleware" file
convention is deprecated. Please use "proxy" instead. »* À traiter un jour, ça
ne gêne pas aujourd'hui.

✅ **`tsc --noEmit` passe sans aucune erreur** (2 octobre 2026). Le build ne
cassera pas sur les types.

✅ **Le stockage des fichiers est propre.** Les ressources ne sont pas dans
`public/` : racine privée dédiée, `resolveInsideRoot()` contre les remontées de
chemin, noms de fichiers non devinables (`timestamp-uuid-nom`), et la route de
téléchargement vérifie la session, le rôle et la propriété. Le dossier
`public/uploads` est vide, c'est un vestige de l'ancienne implémentation.

✅ **L'upload est sérieusement filtré** : signatures binaires vérifiées (PDF,
PNG, JPG, GIF, WEBP), ZIP et SVG bloqués, et les PDF contenant `/JavaScript`,
`/JS`, `/OpenAction`, `/Launch` ou `/AA` sont rejetés.

## ⚠️ Base de donnees : elle avait ete creee avec `db push`

**Constat du 5 octobre 2026.** La base contenait les 17 tables et toutes les
colonnes attendues, **mais aucune table `_prisma_migrations`**.

```
le schema avait ete pousse avec `prisma db push`
-> la base est a jour
-> mais Prisma n'a aucune trace de ce qui a ete applique
```

⛔ `prisma migrate dev` voyait une base pleine et un historique vide, et aurait
propose de **reinitialiser la base**, ce qui aurait detruit tous les packs crees.

⭐ **Corrige par un baseline**, sans rejouer la migration :

```bash
npx prisma migrate resolve --applied 20260904_ready_made_packs
```

La migration ajoutait `is_ready_made` et son index, qui existaient deja.

⛔ **Regle : si Prisma propose de reinitialiser la base, c'est non.**
Il manque un baseline, pas une remise a zero.

### Sauvegarde de la base

```
mysqldump n'est PAS dans le PATH, il est dans WAMP :
  F:/wamp64/bin/mysql/mysql9.1.0/bin/mysqldump.exe
connexion : root, sans mot de passe, port 3306
sauvegardes : F:/Sauvegardes/UsakoSchool/
```

⚠️ Jamais de mot de passe en ligne de commande : un `--defaults-extra-file`
temporaire, puis on le supprime.

## ⚠️⚠️ Le correctif du build a disparu une fois, le 05/10/2026

Une synchronisation a remis `master` sur l'etat distant et a deplace les commits
locaux vers `backup/local-pre-sync-2026-10-05`. La frontiere `<Suspense>` de
`/forum/new` est partie avec, et le build a recasse sans que personne ne le voie.

⭐ **A verifier apres toute synchronisation :**
```bash
grep -c Suspense "app/(public)/forum/new/page.tsx"   # doit etre > 0
npm run build
```

## 6. Pourquoi ça presse un peu

Deux enseignantes ont demandé cet outil, la V1 est terminée depuis le
8 septembre 2026, et elle ne tourne que sur le poste de développement.

Tant que ce n'est pas en ligne, tout le travail se fait sans retour d'usage
réel. Une maîtresse qui l'utilise une semaine dira en deux jours ce qu'on
mettrait deux mois à deviner.

## 7. Build sur GitHub Actions, branche dist (comme PixelSecret)

Le site Node d'Infomaniak n'a droit qu'a environ 950 Mo de mémoire et 1
processeur (limite cgroup du site, même sur le serveur cloud de 12 Go).
`next build` de Next 16 ne tient pas dedans, avec Turbopack comme avec webpack.

Le build se fait donc sur GitHub :

1. Un push sur `master` lance `.github/workflows/publish-dist.yml` : `npm ci`,
   `prisma generate`, tests, `npm run build`.
2. Le dossier `.next` (sans `.next/cache`) est publié sur la branche `dist`,
   en un seul commit poussé en force, avec le SHA de master dans `DIST_SOURCE`.
3. Sur Infomaniak, le bouton Build lance :

   ```bash
   git pull --ff-only && bash scripts/infomaniak-deploy.sh
   ```

   Le script attend que `dist` corresponde au commit du clone (3 minutes au
   plus), relance `npm ci` seulement si `package-lock.json` a changé, fait
   `prisma generate` puis `prisma db push`, et remplace `.next`. Le `.env`,
   `node_modules` et `storage/` restent en place. Journal : `.deploy-logs/latest.log`.

4. Bouton Redémarrer dans le Manager. La commande d'exécution ne change pas :
   `npm run start`.

Variables du dépôt GitHub (Settings, Secrets and variables, Actions, onglet
Variables), lues au build parce que Next les fige :

- `NEXT_PUBLIC_SITE_URL` (obligatoire) : la même valeur que dans le `.env` du serveur.
- `SITE_NOINDEX` (facultatif) : `1` pour forcer l'en-tête noindex.

Aucun secret du serveur (base, Stripe, SMTP, mot de passe du site de test) ne va
sur GitHub : ils sont lus au démarrage depuis le `.env` du serveur.

Si le Build échoue avec "GitHub Actions n'a pas encore publié ce commit",
attendre que le workflow soit vert dans l'onglet Actions, puis relancer Build.

## E-mails, mot de passe oublié et limites de débit

- Les e-mails (code de vérification, liens d'achat, invitations École, lien
  « Mot de passe oublié ») partent tous par `lib/mail.ts` (nodemailer). Variables
  du `.env` du serveur : `SMTP_HOST`, `SMTP_PORT` (587 par défaut, 465 en SSL),
  `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`. Sans `SMTP_HOST` en production, aucun
  e-mail ne part : la page « Mot de passe oublié » répond quand même par son message
  neutre et le serveur écrit un avertissement
  (`[mot-de-passe-oublie] E-mail non envoyé`). « Changer mon mot de passe »
  (Mon compte) marche sans e-mail.
- Le lien du mail est construit avec `NEXT_PUBLIC_SITE_URL` (jamais avec l'en-tête
  Host de la requête). En production, s'il est vide, aucun lien n'est envoyé.
- Table `password_reset_tokens` (nouvelle) : `prisma db push` la crée seul. Les
  liens sont valables 1 heure, une seule fois ; seule leur empreinte SHA-256 est
  gardée. Une réinitialisation ferme toutes les sessions du compte.
- Limites de débit en mémoire du processus (`lib/http/request-limit.ts`, un
  redémarrage les remet à zéro), en plus des quotas durables de `lib/rate-limit.ts` :
  connexion (40 essais par 15 min par IP, 8 échecs par 15 min par IP et e-mail),
  mot de passe oublié (6 demandes par 15 min par IP, 3 liens par heure par adresse),
  réinitialisation (10 par 15 min par IP), paiement (40 par 10 min par IP, étape
  « payer » 10 par 15 min), panier (120 par 10 min), sessions Checkout et portails
  Stripe (15 par 10 min), retour de paiement (60 par 5 min), `catalogue-print`
  (200 par minute). Réponse : 429 avec un message en français et `Retry-After`.
