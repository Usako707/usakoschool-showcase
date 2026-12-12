# Audit de sécurité et de base de données (2 décembre 2026)

Audit fait par lecture du code de `master` (commit 3688028), sans accès à la base de production, sans Stripe en mode live, sans navigateur. Aucune valeur de secret n'est citée ici. Aucun secret n'est présent dans le dépôt : seul `.env.example` existe, avec des valeurs d'exemple.

Légende : **corrigé** = corrigé dans une PR (non fusionnée), **à décider** = demande un choix ou un test avec l'hébergement.

## Résumé

| Gravité | Nombre | Dont corrigés |
| --- | --- | --- |
| Critique | 0 | 0 |
| Élevée | 1 | 1 (PR Premium côté serveur) |
| Moyenne | 7 | 1 (PR sécurité) |
| Faible | 10 | 1 (PR sécurité), 1 corrigé en partie (dépendances) |

Points solides constatés : session JWT signée (HS256) confirmée en base à chaque requête (compte, révocation, rôle), cookie `HttpOnly` + `SameSite=Lax` + `Secure` en production, mots de passe en bcrypt coût 12, comparaison à durée constante pour les connexions inconnues, limites de débit stockées en base (partagées entre processus), signature Stripe vérifiée (HMAC, tolérance 5 minutes, comparaison à durée constante), prix recalculés côté serveur, achats idempotents (`stripe_session_id` unique), codes d'invitation de 128 bits, aucun SQL brut, aucun `eval`, aucune requête sortante hors Stripe et SMTP (pas de SSRF), échappement du JSON-LD, téléversements contrôlés par signature de fichier et appartenance, noms de fichiers générés par le serveur, en-têtes de sécurité (CSP, HSTS, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy), toutes les routes de `app/api/**` vérifiées une par une pour l'authentification (les routes publiques sont volontaires : connexion, inscription, santé, achats sans compte, aperçus de packs, webhook).

## Élevée

1. **Droit Premium vérifié surtout dans le navigateur** (ateliers, Mes créations, export PDF). Corrigé : PR Premium côté serveur (#95).

## Moyenne

1. **Événements d'abonnement Stripe sans ordre ni identifiant** (`lib/premium/store.ts`, `app/api/pdf-prets/webhook/route.ts`). Un ancien événement `customer.subscription.updated` livré après `customer.subscription.deleted` peut remettre Premium. Les achats de PDF ne sont pas concernés (clé unique). Correctif proposé : table des événements traités (identifiant et date Stripe) et refus des événements plus anciens que le dernier appliqué. Demande une migration : à décider.
2. **`AUTH_SECRET` sans contrôle de longueur ni de valeur** (`lib/auth/session.ts`, `lib/packs/ready-pdf-purchases.ts`). Le même secret signe les sessions et les liens de téléchargement. Si la production garde une valeur d'exemple ou courte, les sessions (donc le rôle admin) sont falsifiables. Je n'ai pas pu lire la valeur de production. Correctif proposé : refuser un secret de moins de 32 caractères en production. Non fait, car cela peut arrêter le site si la valeur actuelle est courte : à vérifier d'abord.
3. **CSP permissive** (`lib/http/security-headers.ts`) : `script-src` contient `'unsafe-inline'` et `https://unpkg.com` (worker PDF du forum, sans empreinte SRI). Une injection de HTML ou un compromis du CDN permettrait d'exécuter du script. Correctif proposé : héberger le worker dans `public/`, retirer unpkg, passer aux nonces (rend les pages dynamiques). À décider.
4. **Routes publiques coûteuses sans limite de débit** : `GET /api/teacher/catalogue-print` (traitement d'image avec sharp), `POST /api/pdf-prets/paiement` (création de paiements Stripe), `GET /api/pdf-prets/achats/session`. Risque : saturation du processeur sur l'hébergement mutualisé, ou essais de cartes. Correctif proposé : limite par IP via `rate_limit_events`. Non fait : la galerie peut appeler catalogue-print en rafale, il faut choisir les seuils : à décider. **Corrigé : PR mot de passe oublié et limites de débit (limites par IP en mémoire du processus, voir `lib/http/request-limit.ts`).**
5. **Pas de mot de passe oublié ni de changement de mot de passe** (aucune route). Un compte dont le mot de passe est perdu est perdu. Ce n'est pas une faille, mais c'est un manque de sécurité de compte (et de support). Correctif proposé : réinitialisation par e-mail (jeton à usage unique, durée courte, incrément de `session_version`). Chantier à part : à décider. **Corrigé : PR mot de passe oublié et limites de débit (table `password_reset_tokens`, jeton haché à usage unique valable 1 h, `session_version` incrémenté).**
6. **Migrations Prisma incomplètes** (`prisma/migrations`) : 28 tables sur 37 n'ont aucune instruction `CREATE TABLE` dans l'historique (users, forum, classes, packs, achats, offres admin, écoles...). Le déploiement utilise `prisma db push`. Une base neuve ne peut pas être reconstruite avec `prisma migrate deploy`. Correctif proposé : une migration de base (baseline) générée à partir de `schema.prisma`, puis `prisma migrate resolve --applied` sur les bases existantes. Non fait : demande de choisir la stratégie et de la tester sur une copie de la base. Détail ci-dessous.
7. **Corps JSON non plafonnés dans 40 routes d'API** (`request.json()` direct). Seul le plafond du proxy (12 Mo) s'appliquait. Corrigé : PR sécurité (plafond 256 Ko, test de garde qui interdit `request.json()` direct dans `app/api`).

## Faible

1. Webhook Stripe sans plafond de lecture avant la vérification de signature. Corrigé : PR sécurité (1 Mo).
2. Verrouillage ciblé : 15 échecs de connexion par heure bloquent le compte visé (`lib/rate-limit.ts`). Quelqu'un peut empêcher une personne de se connecter. Compromis volontaire, à garder ou à adoucir.
3. Inscription : « Cet email est déjà utilisé » révèle qu'une adresse a un compte (limité à 10 par heure et par IP).
4. Protection HTTP Basic du site de test inactive si les deux variables sont vides (`lib/http/staging-auth.ts`) : normal en production, à vérifier sur le site de test.
5. Adresse IP lue dans `X-Forwarded-For` en comptant `TRUSTED_PROXY_COUNT` proxys (1 par défaut). Si l'hébergeur ajoute un nombre différent d'entrées, les limites par IP peuvent être contournées. À vérifier avec l'hébergeur.
6. Code de vérification écrit dans la console et dans `/tmp` quand `SMTP_HOST` est absent et que `NODE_ENV` n'est pas `production` (`lib/verification-mail.ts`). Sans effet en production.
7. Aperçu de PDF téléversés servi en `inline` sur le domaine du site (`teacher/resources/[resourceId]/preview`). Les en-têtes `nosniff` et la CSP limitent le risque. Option : servir en téléchargement ou avec `Content-Security-Policy: sandbox`.
8. Données d'enfants (prénoms ou pseudos, tranche d'âge, niveau dans `student_profiles`) : suppression de compte présente (`lib/account-deletion.ts`), page confidentialité présente, mais pas d'export des données (portabilité) ni de purge automatique des comptes inactifs visibles dans le code. À valider avec la page de confidentialité.
9. Limite de PDF serveur (`lib/http/render-limit.ts`) en mémoire du processus : sur plusieurs processus, la limite est par processus.
10. Dépendances (`npm audit`, 12 alertes au départ) : 8 corrigées (dont `cross-spawn`, signalé critique mais limité à Windows et aux outils de développement, et la chaîne eslint) par mise à jour non cassante du fichier de verrouillage. Restent 4 alertes élevées, toutes dans la chaîne `prisma` (outil en ligne de commande : `effect`, `deepmerge-ts`, `@prisma/config`). Elles ne sont pas dans le code qui répond aux visiteuses (le client `@prisma/client` n'est pas touché). La correction demande Prisma 7 (changement majeur) : à planifier, pas urgent.

## Revue du schéma Prisma et de la base

Rien n'a été appliqué à une base. Une PR séparée propose un seul changement de schéma, avec sa migration.

- **Offres admin sans clé étrangère** (`admin_grants.user_id`) : une offre pouvait pointer vers un compte supprimé. Proposé dans la PR base de données : clé étrangère en cascade, avec nettoyage préalable des lignes orphelines. `packId` reste sans clé volontairement (un pack supprimé est ignoré).
- **Tables du forum** (`ForumTopic`, `ForumComment`, `ForumTopicLike`, `ForumCommentLike`, `ForumReport`, `forumcategory`) sans `@@map` : noms en majuscules sous MySQL Linux (sensible à la casse), différents du reste des tables en `snake_case`. Les renommer demande `RENAME TABLE` ; `prisma db push` les supprimerait et les recréerait (perte de données). Non fait : à décider, avec migration manuelle.
- **Colonnes de statut en texte libre** : `users.premium_status`, `school_subscriptions.status`, `school_members.role` et `status`, `admin_grants.kind`. Rien n'empêche une valeur inattendue. Correctif proposé : énumérations Prisma ou contraintes `CHECK` (à tester sur une copie, car `db push` ignore les `CHECK`).
- **`FicheTool`** ne contient que `vocabulaire`, `gommettes`, `progres`, `emploi_du_temps` : cohérent avec ce qui est enregistré dans Mes créations. Les outils lecture et maths CP ne s'enregistrent pas (à confirmer si c'est voulu).
- **Droits Premium** : quatre sources (administratrice, abonnement Stripe, place École, offre admin) réunies dans `hasEffectivePremium`. L'offre admin a une date de fin, mais pas de contrainte qui lie `kind = 'pack'` à un `pack_id` non nul. Correctif proposé avec les contraintes ci-dessus.
- **Index** : les requêtes de limite de débit, de forum, de packs et d'achats ont des index adaptés. Table `rate_limit_events` purgée par l'application (`lib/rate-limit.ts`).
- **Données orphelines** : suppression de compte explicite dans une transaction (`lib/account-deletion.ts`) ; les clés étrangères en cascade couvrent le reste, sauf `admin_grants` (voir plus haut) et les colonnes `granted_by_id` et `revoked_by_id` (historique, volontairement sans clé).
- **Non vérifié** : état réel de la base de production (index présents, lignes orphelines, valeurs de statut), faute d'accès.
