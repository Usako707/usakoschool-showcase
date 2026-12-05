#!/usr/bin/env bash
# Rassemble le build Next dans un dossier pret pour la branche dist.
# Usage : bash scripts/prepare-dist.sh <dossier-sortie>
#
# Contenu :
#   .next/              build complet, sans .next/cache ni les traces
#   DIST_SOURCE         SHA du commit master construit
#   DIST_LOCK_SHA256    empreinte de package-lock.json au moment du build
# Le serveur garde son clone de master (code, node_modules, .env) et ne
# remplace que .next. Voir scripts/infomaniak-deploy.sh.
set -euo pipefail

OUT="${1:?usage: prepare-dist.sh <dossier-sortie>}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

[[ -f .next/BUILD_ID ]] || { echo "pas de .next/BUILD_ID : lancer npm run build avant" >&2; exit 1; }

SHA="${GITHUB_SHA:-$(git rev-parse HEAD)}"

rm -rf "$OUT"
mkdir -p "$OUT"
tar -C "$ROOT" \
  --exclude='.next/cache' \
  --exclude='.next/trace' \
  --exclude='.next/trace-build' \
  --exclude='.next/diagnostics' \
  -cf - .next | tar -C "$OUT" -xf -

printf '%s\n' "$SHA" > "$OUT/DIST_SOURCE"
sha256sum package-lock.json | cut -d' ' -f1 > "$OUT/DIST_LOCK_SHA256"

# Le build ne doit pas embarquer de chemin vers un .env ni de secret serveur.
if [[ -e "$OUT/.env" ]]; then
  echo ".env present dans le dist, refus" >&2
  exit 1
fi

echo "dist pret dans $OUT (source ${SHA:0:12}, $(du -sh "$OUT" | cut -f1))"
