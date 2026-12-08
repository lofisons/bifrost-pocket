# 28: Controllers on Android

**What to build:** A USB or Bluetooth controller works in the Android app. Try first whether the WebView's Web MIDI works once its permission request is granted (`onPermissionRequest`); if it does, that is all. If not, the shell bridges `android.media.midi` to the page, sending the same raw bytes the web sends as `{type: "midi"}`, and reports devices coming and going so the set face lists them.

**Blocked by:** 27

**Status:** dropped (ADR 0009: Bifrost Pocket is a sketching app; the controller this was for, the FM-1, moved to a project of its own)

**Spec:** `../spec.md`

- [ ] Which of the two ways was needed, and on which Android versions it was tried, is written here
- [ ] A USB keyboard plays the track in hand on a real phone, and a learned knob moves
- [ ] Unplugging and plugging it back is noticed without restarting the app
- [ ] The app still builds by hand from Maven Central
