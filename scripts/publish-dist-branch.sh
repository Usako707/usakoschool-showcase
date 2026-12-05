#!/usr/bin/env bash
# Pousse le dossier prepare par prepare-dist.sh sur la branche dist.
# Usage (GitHub Actions seulement) : bash scripts/publish-dist-branch.sh <dossier>
#
# Un seul commit orphelin, pousse en force : la branche dist ne garde pas
# d'historique et reste legere a recuperer pour le serveur.
# Authentification : GITHUB_TOKEN du workflow (pas de PAT), en en-tete http
# pose seulement dans le depot temporaire, comme pour PixelSecret.
set -euo pipefail

SRC="${1:?usage: publish-dist-branch.sh <dossier>}"
DIST_BRANCH="${DIST_BRANCH:-dist}"

die() { echo "publish-dist: $*" >&2; exit 1; }

[[ "${GITHUB_ACTIONS:-}" == "true" ]] || die "reserve a GitHub Actions (pas de force-push depuis un PC)"
[[ "${GITHUB_REF:-}" == "refs/heads/master" ]] || die "refus: GITHUB_REF=${GITHUB_REF:-absent}, seule master publie dist"
[[ -n "${GITHUB_TOKEN:-}" ]] || die "GITHUB_TOKEN manquant"
[[ "${GITHUB_REPOSITORY:-}" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || die "GITHUB_REPOSITORY invalide"
[[ -f "$SRC/.next/BUILD_ID" ]] || die "$SRC/.next/BUILD_ID introuvable"
[[ -f "$SRC/DIST_SOURCE" ]] || die "$SRC/DIST_SOURCE introuvable"

SHA="$(tr -d '\n' < "$SRC/DIST_SOURCE")"
REMOTE="https://github.com/${GITHUB_REPOSITORY}.git"
ENCODED="$(printf 'x-access-token:%s' "$GITHUB_TOKEN" | base64 -w 0)"
echo "::add-mask::${ENCODED}"

WORKDIR="$(mktemp -d)"
trap 'rm -rf "$WORKDIR"' EXIT

git -C "$WORKDIR" init -q -b "$DIST_BRANCH"
git -C "$WORKDIR" config user.name "github-actions[bot]"
git -C "$WORKDIR" config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git -C "$WORKDIR" config commit.gpgsign false
git -C "$WORKDIR" config http.https://github.com/.extraheader "AUTHORIZATION: basic ${ENCODED}"
git -C "$WORKDIR" remote add origin "$REMOTE"

# Un build plus ancien ne doit pas ecraser un build plus recent.
LATEST="$(git -C "$WORKDIR" ls-remote origin refs/heads/master | cut -f1)"
if [[ -n "$LATEST" && "$LATEST" != "$SHA" ]]; then
  echo "master a avance (${LATEST:0:12}) depuis ce build (${SHA:0:12}) : publication annulee, le build suivant publiera."
  exit 0
fi

cp -a "$SRC/." "$WORKDIR/"
cat > "$WORKDIR/README.md" <<TXT
Branche generee par GitHub Actions (publish-dist.yml). Ne pas modifier a la main.
Build Next de master ${SHA}.
Le serveur la recupere avec scripts/infomaniak-deploy.sh.
TXT
git -C "$WORKDIR" add -A -f
git -C "$WORKDIR" commit -q -m "Build Next depuis ${SHA:0:12}" -m "source: ${SHA}"
git -C "$WORKDIR" push --force origin "HEAD:refs/heads/${DIST_BRANCH}"
echo "dist publiee depuis ${SHA:0:12}"
