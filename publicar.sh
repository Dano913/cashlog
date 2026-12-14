#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"
npm run build
touch dist/.nojekyll

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

cp -r dist/. "$TMP_DIR"/
cd "$TMP_DIR"
git init -b gh-pages >/dev/null
git add -A
git commit -m "Deploy CashLog to GitHub Pages ($(date '+%Y-%m-%d %H:%M'))" >/dev/null
git push --force "https://github.com/Dano913/cashlog.git" gh-pages

echo "OK: CashLog publicado en GitHub Pages (https://dano913.github.io/cashlog/)"
