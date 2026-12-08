# Install

Bifrost Pocket has no account, no network use and no telemetry. Sets stay on your device.

None of the packages is signed with a paid developer certificate, so each system asks once whether you trust it. The steps below say how to answer.

## In a browser (any device)

Open the web app. To keep it like an app:

- **Chrome, Edge (desktop and Android)**: the install icon in the address bar, or the menu → *Install Bifrost Pocket*.
- **Safari on iPhone and iPad**: Share → *Add to Home Screen*.
- **Safari on a Mac**: File → *Add to Dock*.

After the first visit it opens with no network.

To host it yourself, serve the `docs/` folder of this repository from any static host: it is the whole public site, with a front page and the app under `app/` (the `web` zip is the app alone). On GitHub: Settings → Pages → *Deploy from a branch* → `main`, `/docs`. For a domain of your own, put its name in `site/CNAME` and rebuild. The front page links each download to a file of the GitHub release `v<version>` (`DOWNLOADS`, at the bottom of `site/index.html`): publish that release with the zips of `release/` attached and the links work, with nothing else to host. The official site, lofisons.com/mjolnir, is built from the `lofisons/lofisons` repository, which carries a copy of the app.

## Linux

```bash
chmod +x Bifrost-Pocket-0.3.0-x86_64.AppImage
```

```bash
./Bifrost-Pocket-0.3.0-x86_64.AppImage
```

If it does not start for want of FUSE, run it with `--appimage-extract-and-run`.

## Windows

Run `Bifrost-Pocket-0.3.0-setup.exe`, or just start `Bifrost-Pocket-0.3.0-portable.exe`, which installs nothing. SmartScreen will say the publisher is unknown: *More info* → *Run anyway*.

## macOS

Open the disk image for your Mac (`arm64` for Apple silicon, `x64` for Intel) and drag Bifrost Pocket to Applications. The first time, right-click the app → *Open* → *Open*. If macOS says the app is damaged, it is only the download's quarantine mark:

```bash
xattr -cr "/Applications/Bifrost Pocket.app"
```

## Android

Open `Bifrost-Pocket-0.3.0.apk` on the phone and allow your file manager or browser to install apps when asked. It needs Android 8 or newer. Exports land in `Downloads/Bifrost Pocket`.

## Build every package yourself

One script builds them all on a Linux machine, with no Mac, no Windows, no Android Studio and no CI service:

```bash
sh scripts/release.sh
```

It needs Rust with the `wasm32-unknown-unknown` target, Node 22 and pnpm, a JDK, python3, zip, xorriso, wine with 32-bit support and `rcodesign` (`cargo install apple-codesign`). To build only some: `sh scripts/release.sh web linux`.

The Android key is made on the first build and kept in `android/.keys`. Keep that folder: an update must be signed with the same key.

## What has been tried, and where

The web app and the desktop app are driven by the test suite in Chromium on Linux, with the real engine. The Windows, macOS and Android packages are built and inspected (signatures, manifests, contents) but were made on a machine that cannot run them: the first launch on each is yours.
