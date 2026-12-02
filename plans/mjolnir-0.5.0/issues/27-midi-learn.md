# 27: Any controller can be learned, and the FM-1 comes ready

**What to build:** Holding or right-clicking a knob, fader, pad, lane, transport key or punch effect offers *learn*; the next controller message binds to it; *forget* unbinds (spec: controllers). Bindings are kept per controller by its name; the set face's *controllers* lists what is connected and what is bound, and clears, exports and imports a layout as JSON. The fixed routing of today becomes the default layout. A bound knob takes over only once the hardware passes the value on screen.

A layout for the M-VAVE FM-1 running Sloop ships in `ui/src/lib/controllers/`, made only from what the device sends: read its public MIDI documentation (the FM-1 custom firmware hub's protocol notes, Sloop's own manual), never its source (ADR 0005). Write here what could be verified without the hardware, and a checklist for the owner, who has one.

**Blocked by:** 06a

**Status:** ready-for-agent

**Spec:** `../spec.md`

- [ ] A CC learned onto a knob moves it, with no jump on first touch, and survives a restart
- [ ] A note learned onto a pad plays it; a note learned onto *play* starts and stops
- [ ] Two controllers keep separate layouts
- [ ] A layout exports and imports
- [ ] A keyboard with nothing learned behaves exactly as in 0.4.0
- [ ] The FM-1's layout loads when a device of its name connects; the owner's checklist is in this ticket
