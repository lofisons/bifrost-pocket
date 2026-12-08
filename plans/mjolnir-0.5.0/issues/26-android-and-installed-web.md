# 26: Opening and sharing a project on Android and in the installed web app

**What to build:** Android opens a `.lf` from a file manager or a share, hands one over through the share sheet as well as into Downloads/Mjolnir, and still opens `.mjolnir`. The installed web app's manifest handles `.lf` and `.mjolnir`; the service worker's cache moves to `mjolnir-v2` and keeps the piano file, the lessons and the loop library for offline. The package still builds by hand with `android/build.sh` from Maven Central only.

**Blocked by:** 19, 03

**Status:** in-progress (built; every check below needs a real phone or a browser with the network off, and the release APK the owner's signing key)

**Spec:** `../spec.md`

- [ ] A `.lf` tapped in a file manager and one shared from another app both open in Mjolnir on a real phone
- [ ] *save a copy* reaches another app through the share sheet
- [ ] The installed web app opens a `.lf` from the system on a desktop browser that supports file handling
- [ ] With the network off after one visit, a piano sounds, a lesson opens and the loop shelf lists
- [ ] The APK installs over 0.4.0 and the sets made there are listed

## Comments

- 2026-12-08: `android/build.sh` reaches Maven Central again and builds
  `release/android/Mjolnir-1.0.0.apk` (7.8 MB, the piano still inside the
  module until ticket 10). The activity opens a project from VIEW (by
  extension, and by `application/x-bifrost-project`) and from SEND (a
  share from another app: `application/x-bifrost-project`, `application/zip`,
  `application/octet-stream`); *save this project to a file* writes the copy
  into Downloads/Mjolnir and opens the share sheet on it
  (`MjolnirHost.share`, Android 10 and later; on 8 and 9 the copy stays in
  the app's folder, which another app cannot be lent without a provider).
  The installed web app's `file_handlers` take `.lf` by Bifrost's type and
  as a zip, and `.mjolnir`; the service worker's cache is `mjolnir-v2` and,
  on install, keeps what a first visit may not have fetched (the module with
  the piano, the workers, the theme, the three demos). The loop shelf is in
  the page's script and kept with it; the lessons are ticket 24's.
- **Signing.** This APK was signed with a key made in this session
  (`android/.keys`, not in the repository), so it will not install over an
  APK signed with the owner's key. The release APK has to be built where the
  owner's `android/.keys` is.
- Not tried: everything on a phone (opening from a file manager and from a
  share, the share sheet, installing over 0.4.0) and offline in a browser.
