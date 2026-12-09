#!/bin/sh
# Put the public site together in docs/: the front page (site/), and the web
# app (dist/, built by `pnpm build`) under app/. Any static host can serve it.
set -e
cd "$(dirname "$0")/.."
V=$(sed -n 's/^version = "\(.*\)"/\1/p' Cargo.toml | head -1)
[ -f dist/index.html ] || { echo "build the app first: pnpm build" >&2; exit 1; }
# everything but the handover of the 2.0 migration, which lives beside the site
mkdir -p docs
find docs -mindepth 1 -maxdepth 1 ! -name MIGRATION-2.0.md ! -name migration-2.0 -exec rm -rf {} +
mkdir -p docs/img
cp -r dist docs/app
sed "s/@VERSION@/$V/g" site/index.html > docs/index.html
cp site/img/* docs/img/
cp guide/img/desk-loops.jpg guide/img/desk-roll.jpg guide/img/desk-song.jpg guide/img/desk-mix.jpg docs/img/
cp LICENSE docs/LICENSE.txt
# GitHub Pages: serve the files as they are
touch docs/.nojekyll
# a custom domain, when there is one: put its name in site/CNAME
if [ -f site/CNAME ]; then cp site/CNAME docs/CNAME; fi
