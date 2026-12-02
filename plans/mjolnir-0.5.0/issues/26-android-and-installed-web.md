# 26: Opening and sharing a project on Android and in the installed web app

**What to build:** Android opens a `.lf` from a file manager or a share, hands one over through the share sheet as well as into Downloads/Mjolnir, and still opens `.mjolnir`. The installed web app's manifest handles `.lf` and `.mjolnir`; the service worker's cache moves to `mjolnir-v2` and keeps the piano file, the lessons and the loop library for offline. The package still builds by hand with `android/build.sh` from Maven Central only.

**Blocked by:** 19, 03

**Status:** ready-for-agent

**Spec:** `../spec.md`

- [ ] A `.lf` tapped in a file manager and one shared from another app both open in Mjolnir on a real phone
- [ ] *save a copy* reaches another app through the share sheet
- [ ] The installed web app opens a `.lf` from the system on a desktop browser that supports file handling
- [ ] With the network off after one visit, a piano sounds, a lesson opens and the loop shelf lists
- [ ] The APK installs over 0.4.0 and the sets made there are listed
