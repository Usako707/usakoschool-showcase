#!/usr/bin/env bash
# Deploiement leger sur le serveur Infomaniak, lance par le bouton Build.
#
# Commande Build du Manager :
#   git pull --ff-only && bash scripts/infomaniak-deploy.sh
#
# Le build Next ne tourne plus ici : le site n'a droit qu'a environ 950 Mo
# et 1 processeur, trop peu pour Next 16. GitHub Actions construit master
# et publie le dossier .next sur la branche dist (publish-dist.yml).
# Ce script :
#   1. attend que dist corresponde au commit du clone (HEAD) ;
#   2. relance npm ci seulement si package-lock.json a change ;
#   3. prisma generate puis prisma db push (comme avant) ;
#   4. remplace .next par celui de dist (le cache d'images est garde).
# .env, node_modules, storage/ et les autres fichiers non suivis restent en place.
# Il ne redemarre pas Node : bouton Redemarrer du Manager ensuite.
#
# Reglages (variables d'environnement, facultatives) :
#   DIST_BRANCH=dist            branche a recuperer
#   DEPLOY_WAIT_SECONDS=180     attente maximale de dist si Actions n'a pas fini
#   DEPLOY_FORCE_NPM_CI=1       forcer npm ci
#   DEPLOY_SKIP_DB_PUSH=1       ne pas lancer prisma db push
set -euo pipefail

APP="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIST_BRANCH="${DIST_BRANCH:-dist}"
WAIT_SECONDS="${DEPLOY_WAIT_SECONDS:-180}"
LOG_DIR="$APP/.deploy-logs"
mkdir -p "$LOG_DIR"
LOG_FILE="$LOG_DIR/deploy-$(date +%Y%m%d-%H%M%S).log"
ln -sfn "$(basename "$LOG_FILE")" "$LOG_DIR/latest.log"
exec > >(tee -a "$LOG_FILE") 2>&1
# Garder les 20 derniers journaux.
find "$LOG_DIR" -maxdepth 1 -name "deploy-*.log" -printf "%T@ %p\n" | sort -rn | tail -n +21 | cut -d" " -f2- | xargs -r rm -f

START=$(date +%s)
log() { printf '[%s +%ss] %s\n' "$(date +%H:%M:%S)" "$(( $(date +%s) - START ))" "$*"; }
die() { log "ECHEC: $*"; log "Le .next en ligne n'est remplace qu'a la derniere etape : il reste celui d'avant."; exit 1; }

cd "$APP"
[[ -d .git ]] || die "pas de depot git dans $APP"
[[ -f .env ]] || log "attention: pas de .env dans $APP"

exec 9>"$APP/.git/infomaniak-deploy.lock"
flock -n 9 || die "un deploiement est deja en cours"

HEAD_SHA="$(git rev-parse HEAD)"
log "node $(node -v), dossier $APP"
log "code: $(git log -1 --format='%h %s' HEAD)"

fetch_dist() {
  timeout 120 git fetch --quiet origin "+refs/heads/${DIST_BRANCH}:refs/remotes/origin/${DIST_BRANCH}"
}

dist_source() {
  git show "refs/remotes/origin/${DIST_BRANCH}:DIST_SOURCE" 2>/dev/null | tr -d '\n'
}

# 1. dist doit venir exactement du commit du clone.
fetch_dist || die "git fetch origin ${DIST_BRANCH} impossible"
DIST_SHA="$(dist_source)"
while [[ "$DIST_SHA" != "$HEAD_SHA" ]]; do
  if (( $(date +%s) - START >= WAIT_SECONDS )); then
    die "dist vient de ${DIST_SHA:0:12}, le code est sur ${HEAD_SHA:0:12}. GitHub Actions n'a pas encore publie ce commit (onglet Actions du depot). Relancer Build quand il est vert."
  fi
  log "dist (${DIST_SHA:0:12}) pas encore a jour pour ${HEAD_SHA:0:12}, nouvel essai dans 15 s"
  sleep 15
  fetch_dist || die "git fetch origin ${DIST_BRANCH} impossible"
  DIST_SHA="$(dist_source)"
done
log "dist: $(git log -1 --format='%h %s' "refs/remotes/origin/${DIST_BRANCH}")"

# 2. Dependances : npm ci seulement si le lock a change.
LOCK_SHA="$(sha256sum package-lock.json | cut -d' ' -f1)"
DIST_LOCK="$(git show "refs/remotes/origin/${DIST_BRANCH}:DIST_LOCK_SHA256" 2>/dev/null | tr -d '\n')"
[[ "$DIST_LOCK" == "$LOCK_SHA" ]] || die "package-lock.json du clone different de celui du build"
STAMP="node_modules/.deploy-lock-sha256"
if [[ "${DEPLOY_FORCE_NPM_CI:-}" == "1" || ! -f "$STAMP" || "$(cat "$STAMP")" != "$LOCK_SHA" ]]; then
  log "npm ci (package-lock.json a change)"
  # Cache npm vide et jetable : avec un cache deja rempli, npm ci lit les
  # paquets en parallele depuis le disque et depasse 1 Go (tue par la limite
  # du site). En telechargeant, il reste sous la limite (mesure : 25 s).
  NPM_TMP_CACHE="$APP/.deploy-npm-cache"
  rm -rf "$NPM_TMP_CACHE"
  npm ci --no-audit --no-fund --maxsockets=3 --cache="$NPM_TMP_CACHE" || { rm -rf "$NPM_TMP_CACHE"; die "npm ci"; }
  rm -rf "$NPM_TMP_CACHE"
  printf '%s\n' "$LOCK_SHA" > "$STAMP"
else
  log "dependances deja a jour, npm ci saute"
fi

# 3. Prisma, comme l'ancienne commande Build.
log "prisma generate"
npx prisma generate || die "prisma generate"
if [[ "${DEPLOY_SKIP_DB_PUSH:-}" != "1" ]]; then
  log "prisma db push"
  npx prisma db push --skip-generate || die "prisma db push"
fi

# 4. Echange de .next.
NEW="$APP/.next.deploy-new"
OLD="$APP/.next.deploy-old"
rm -rf "$NEW" "$OLD"
mkdir -p "$NEW"
log "extraction de ${DIST_BRANCH}"
git archive "refs/remotes/origin/${DIST_BRANCH}" .next | tar -x -C "$NEW" || die "extraction de ${DIST_BRANCH}"
[[ -s "$NEW/.next/BUILD_ID" ]] || die "BUILD_ID absent du dist"
printf '%s\n' "$HEAD_SHA" > "$NEW/.next/DIST_SOURCE"
if [[ -d .next ]]; then
  mv .next "$OLD"
  [[ -d "$OLD/cache" ]] && mv "$OLD/cache" "$NEW/.next/cache"
fi
mv "$NEW/.next" .next
rm -rf "$NEW" "$OLD"
log "nouveau .next en place (BUILD_ID $(cat .next/BUILD_ID))"

cat <<TXT

============================================================
Deploiement termine en $(( $(date +%s) - START )) s.
Code et build : ${HEAD_SHA:0:12}
Redemarrer Node dans le Manager Infomaniak (bouton Redemarrer).
Journal : $LOG_FILE
============================================================
TXT
