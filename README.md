# UsakoSchool

This repository is a public showcase snapshot of the UsakoSchool source code. Active development happens in a private repository. The live site is https://usakoschool.fr.

Web app educative fantasy (mobile-first) pour enfants, basee sur Next.js.

## Stack
- Next.js (App Router) + React + TypeScript
- Prisma + MySQL
- Auth API locale: `register`, `login`, `logout`, `me`

## Terminologie niveaux
- `5_6`: Maternelle
- `8_9`: Élémentaire

## Demarrage local
1. Installer Node LTS.
2. Installer les dependances:
```bash
npm install
```
3. Verifier le fichier `.env`:
```bash
DATABASE_URL="mysql://root@localhost:3306/usakoschool"
AUTH_SECRET="dev-only-secret-change-me"
```
4. Generer le client Prisma:
```bash
npm run prisma:generate
```
5. Pousser le schema vers MySQL:
```bash
npm run prisma:push
```
6. Lancer l'app:
```bash
npm run dev
```

## Preview sur telephone (live)
Pour tester les changements en direct sur ton telephone:

1. Lance le serveur en mode acces reseau:
```bash
npm run dev:phone
```
2. Ton telephone doit etre sur le meme Wi-Fi que ton PC.
3. Depuis WSL, recupere l'IP Windows (pas l'IP WSL `172.x.x.x`):
```bash
cmd.exe /C ipconfig
```
4. Ouvre sur ton telephone:
```text
http://IP_WINDOWS:3000
```

Si l'acces LAN ne passe pas (pare-feu/reseau), utilise un tunnel temporaire:
1. Terminal A:
```bash
npm run dev:phone
```
2. Terminal B:
```bash
npm run share:phone
```
3. Ouvre sur ton telephone l'URL `https://...` affichee par `localtunnel`.

Notes:
- Autorise Node.js/Next.js sur le reseau prive dans le pare-feu Windows.
- Avec un VPN actif (ex: NordVPN), n'utilise pas l'IP tunnel `10.5.x.x` pour le telephone:
  prends l'IP LAN de la carte `Ethernet`/`Wi-Fi` (souvent `192.168.x.x`).
- Si besoin, desactive l'option VPN qui masque le LAN (ex: `Invisibility on LAN`).
- Le mode tunnel est pratique pour debug, pas pour production.

## API Auth
- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `GET /api/students/profiles`
- `POST /api/students/profiles`
- `PATCH /api/students/profiles/:profileId`
- `DELETE /api/students/profiles/:profileId`
- `GET /api/students/missions/active?profileId=...`
- `POST /api/games/coloriage-mystere/session`
- `POST /api/games/atelier-potions/session`
- `POST /api/games/attrape-bonne-reponse/session`
- `GET /api/rewards/chest?profileId=...`
- `POST /api/rewards/purchase`
- `POST /api/rewards/equip`
- `GET /api/teacher/dashboard/overview`
- `GET /api/teacher/dashboard/export`
- `GET /api/teacher/missions`
- `GET /api/teacher/missions/progress`
- `POST /api/teacher/missions`
- `GET /api/teacher/missions/:missionId`
- `PATCH /api/teacher/missions/:missionId`
- `GET /api/teacher/resources`
- `POST /api/teacher/resources`
- `POST /api/teacher/resources/upload`
- `PATCH /api/teacher/resources/:resourceId`
- `DELETE /api/teacher/resources/:resourceId`
- `POST /api/teacher/resources/:resourceId/download`
- `GET /api/teacher/resources/downloads`

`GET /api/teacher/dashboard/overview` accepte les filtres optionnels:
- `classId`
- `profileId`
- `gameCode`
- `limit`

`GET /api/teacher/dashboard/export` accepte:
- `format=csv|pdf`
- `classId` (optionnel)
- `profileId` (optionnel)
- `gameCode` (optionnel)
- `limit` (optionnel, max 1000)

`POST /api/games/coloriage-mystere/session`, `POST /api/games/atelier-potions/session` et
`POST /api/games/attrape-bonne-reponse/session` acceptent aussi:
- `missionId` (optionnel) pour valider explicitement la mission lancée depuis le Royaume.

`GET /api/teacher/missions` accepte:
- `classId` (optionnel)
- `includeArchived=true|false` (optionnel)

## Pages V1 disponibles
- `/` accueil Usako
- `/teacher/register` inscription maitresse/parent
- `/teacher/login` connexion
- `/teacher/dashboard` dashboard basique
- `/teacher/missions` missions de classe
- `/teacher/resources` ressources maitresse
- `/play/profiles` choix profil enfant dedie
- `/play/royaume` carte du Royaume (hub enfant)
- `/play/coffre` coffre magique (inventaire, boutique, badges)
- `/games/coloriage-mystere` mini-jeu Canvas MVP
- `/games/atelier-potions` mini-jeu Atelier des Potions (placeholders)
- `/games/attrape-bonne-reponse` mini-jeu Attrape la Bonne Reponse (Canvas MVP)

## Audio placeholders
- `public/audio/click.wav`
- `public/audio/success.wav`
- `public/audio/error.wav`
- `public/audio/reward.wav`

## Important Windows/WSL
Si tu lances le projet dans PowerShell Windows, fais aussi `npm install` depuis PowerShell.
Evite de melanger `npm install` entre WSL et Windows dans le meme dossier, sinon `next` peut ne pas etre reconnu.

## Dossiers
- `app/`: pages et API routes Next.js
- `prisma/`: schema Prisma
- `features/`: domaines metier (games/rewards/teacher)
- `docs/`: cadrage produit et technique
