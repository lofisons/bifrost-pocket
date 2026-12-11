#!/bin/sh
# Build everything Bifrost Pocket ships, on one Linux machine:
#
#   release/Bifrost-Pocket-<v>-web.zip            the web app (any static host, or installed from a browser)
#   release/Bifrost-Pocket-<v>-linux-x64.zip      an AppImage
#   release/Bifrost-Pocket-<v>-windows-x64.zip    an installer and a portable exe
#   release/Bifrost-Pocket-<v>-mac-arm64.zip      a disk image for Apple silicon
#   release/Bifrost-Pocket-<v>-mac-x64.zip        a disk image for Intel Macs
#   release/Bifrost-Pocket-<v>-android.zip        an APK
#
# and docs/, the public site: its front page, and the web app under app/.
#
#   sh scripts/release.sh            everything
#   sh scripts/release.sh web linux  only those (web, linux, windows, mac, android)
#
# Needs: Rust with the wasm32-unknown-unknown target, Node 22 and pnpm, a JDK,
# python3, zip, xorriso (the Mac disk image), wine with 32-bit support (the
# Windows installer runs its own uninstaller builder), and rcodesign
# (`cargo install apple-codesign`) to sign the Mac app so Apple silicon will
# run it. Nothing here needs a Mac, Windows, Android Studio or a CI service.
# Wine fails to start when TMPDIR is set: run with `env -u TMPDIR` where it is.
set -e
cd "$(dirname "$0")/.."
ROOT=$(pwd)
V=$(sed -n 's/^version = "\(.*\)"/\1/p' Cargo.toml | head -1)
WANT=${*:-web linux windows mac android}
OUT="$ROOT/release"
mkdir -p "$OUT"
has() { case " $WANT " in *" $1 "*) return 0 ;; *) return 1 ;; esac; }
pack() { (cd "$2" && shift 2 && rm -f "$OUT/$NAME" && zip -q -r -y "$OUT/$NAME" "$@"); echo "  $NAME"; }

echo "the web app"
pnpm install --silent
pnpm build >/dev/null
cargo run -q --release -p pocket-engine --example demos >/dev/null
pnpm exec vite build >/dev/null
cp LICENSE dist/LICENSE.txt
# the public site, kept in the repository so any static host (GitHub Pages
# from main, /docs) can serve it: the front page, and the app under app/
sh scripts/build-site.sh
if has web; then NAME="Bifrost-Pocket-$V-web.zip" pack x dist .; fi

if has linux || has windows || has mac; then
  echo "the desktop shell"
  (cd desktop && pnpm install --silent && node node_modules/electron/install.js)
  rm -rf desktop/app && cp -r dist desktop/app
  rm -f desktop/app/sw.js
fi

if has linux; then
  echo "linux"
  (cd desktop && pnpm exec electron-builder --linux AppImage --x64 >/dev/null)
  NAME="Bifrost-Pocket-$V-linux-x64.zip" pack x "$OUT/desktop" "Bifrost-Pocket-$V-x86_64.AppImage"
fi

if has windows; then
  echo "windows"
  (cd desktop && WINEDEBUG=-all pnpm exec electron-builder --win nsis portable --x64 >/dev/null)
  NAME="Bifrost-Pocket-$V-windows-x64.zip" pack x "$OUT/desktop" "Bifrost-Pocket-$V-setup.exe" "Bifrost-Pocket-$V-portable.exe"
fi

if has mac; then
  echo "mac"
  SIGN=${RCODESIGN:-rcodesign}
  for arch in arm64 x64; do
    (cd desktop && pnpm exec electron-packager . "Bifrost Pocket" --platform=darwin --arch=$arch --out="$OUT/mac" --overwrite \
      --icon=build/icon.icns --app-bundle-id=com.lofisons.bifrostpocket --app-category-type=public.app-category.music \
      --extend-info=mac-info.plist --asar --ignore='^/node_modules' --ignore='^/after-pack.cjs' \
      --ignore='^/mac-info.plist' --ignore='^/\.npmrc' --ignore='^/pnpm-lock.yaml' --ignore='^/tests' --ignore='\.test\.cjs$' --ignore='^/pnpm-workspace.yaml' >/dev/null 2>&1)
    # an ad-hoc signature: without one, Apple silicon refuses to start the app
    "$SIGN" sign "$OUT/mac/Bifrost Pocket-darwin-$arch/Bifrost Pocket.app" >/dev/null 2>&1
    rm -rf "$OUT/mac/dmg-$arch" && mkdir -p "$OUT/mac/dmg-$arch"
    cp -a "$OUT/mac/Bifrost Pocket-darwin-$arch/Bifrost Pocket.app" "$OUT/mac/dmg-$arch/"
    ln -s /Applications "$OUT/mac/dmg-$arch/Applications"
    xorriso -as mkisofs -V "Bifrost Pocket" -r -hfsplus -o "$OUT/mac/Bifrost-Pocket-$V-mac-$arch.dmg" "$OUT/mac/dmg-$arch" >/dev/null 2>&1
    NAME="Bifrost-Pocket-$V-mac-$arch.zip" pack x "$OUT/mac" "Bifrost-Pocket-$V-mac-$arch.dmg"
  done
fi

if has android; then
  echo "android"
  sh android/build.sh >/dev/null 2>&1
  NAME="Bifrost-Pocket-$V-android.zip" pack x "$OUT/android" "Bifrost-Pocket-$V.apk"
fi

(cd "$OUT" && sha256sum Bifrost-Pocket-"$V"-*.zip > SHA256SUMS.txt)
ls -la "$OUT"/*.zip
