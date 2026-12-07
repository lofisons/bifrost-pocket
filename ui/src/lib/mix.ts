// *mix it* as the interface says it: what the mix heard each track as (its
// role, the mixing engine's id), in words.
export const ROLE_WORDS: Record<string, string> = {
  kick: "kick",
  snare: "snare",
  toms: "toms",
  hats: "hats",
  drums: "drums",
  perc: "percussion",
  bass: "bass",
  sub: "sub",
  guitar: "guitar",
  lead: "lead",
  acoustic: "acoustic guitar",
  keys: "keys",
  synth: "pad",
  vocal: "voice",
  backing: "backing voices",
  fx: "other",
  mix: "full mix",
};

/** What the mix heard a track as, in English words (`tx` translates them). */
export const roleWords = (role: string) => ROLE_WORDS[role] ?? role;
