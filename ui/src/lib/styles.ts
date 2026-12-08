// What *start a beat* offers: a style is a tempo, a key, a kit, its genre's
// main drum loop from the shelf, and the sounds a bass and a keys track
// would take when the person adds them. Empty is 0.4.0's *start a beat*.

import type { InstrumentSpec } from "./api.ts";

export type Style = {
  id: string;
  /** The words on its card, English and Spanish. */
  en: string;
  es: string;
  bpm: number;
  /** Key: root 0–11 (C = 0) and Bifrost Pocket's scale kind. */
  root: number;
  scale: string;
  kit: string;
  /** The library loop the kit plays, by id. */
  loop: string;
  bass: InstrumentSpec;
  keys: InstrumentSpec;
};

const synth = (preset: string) => ({ type: "synth", preset }) as InstrumentSpec;

export const STYLES: Style[] = [
  { id: "lofi", en: "lo-fi", es: "lo-fi", bpm: 78, root: 9, scale: "minor", kit: "lo_fi", loop: "lofi-main", bass: synth("shadow_sub"), keys: synth("rhodes") },
  { id: "boom-bap", en: "boom bap", es: "boom bap", bpm: 90, root: 2, scale: "minor", kit: "shadow", loop: "boom-bap-main", bass: synth("session_bass"), keys: synth("soft_piano") },
  { id: "trap", en: "trap", es: "trap", bpm: 140, root: 4, scale: "minor", kit: "trap", loop: "trap-main", bass: synth("bass808"), keys: synth("fm_bell") },
  { id: "drill", en: "drill", es: "drill", bpm: 142, root: 6, scale: "minor", kit: "trap", loop: "drill-main", bass: synth("bass808"), keys: synth("strings") },
  { id: "house", en: "house", es: "house", bpm: 124, root: 5, scale: "minor", kit: "modular", loop: "house-main", bass: synth("bass"), keys: synth("organ") },
  { id: "techno", en: "techno", es: "techno", bpm: 130, root: 9, scale: "minor", kit: "modular", loop: "techno-main", bass: synth("sub_bass"), keys: synth("pad") },
  { id: "dnb", en: "drum and bass", es: "drum and bass", bpm: 172, root: 7, scale: "minor", kit: "session", loop: "dnb-main", bass: synth("sub_bass"), keys: synth("pad") },
  { id: "reggaeton", en: "reggaeton", es: "reguetón", bpm: 94, root: 11, scale: "minor", kit: "session", loop: "reggaeton-main", bass: synth("bass808"), keys: synth("pluck") },
  { id: "pop", en: "pop", es: "pop", bpm: 110, root: 0, scale: "major", kit: "session", loop: "pop-main", bass: synth("bass"), keys: synth("piano") },
  { id: "rock", en: "rock", es: "rock", bpm: 120, root: 4, scale: "minor", kit: "shadow", loop: "rock-main", bass: synth("contrabass"), keys: synth("organ") },
  { id: "funk", en: "funk", es: "funk", bpm: 104, root: 2, scale: "dorian", kit: "session", loop: "funk-main", bass: synth("session_bass"), keys: synth("rhodes") },
];
