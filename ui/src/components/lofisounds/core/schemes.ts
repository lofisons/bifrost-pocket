// The colour schemes (2.0.3): a work an app makes (a video, a cover, a
// canvas) in the colours of a famous editor theme, of its own picture, or
// of three colours of your own, each in a light and a dark, and monochrome
// in an AMOLED black too. lofisons' own stay the main ones: paper in light,
// ultramarine in dark. A scheme is a paper, an ink, five bands (orange,
// lilac, green, sky and the red of progress, as the theme's) and a register
// (what prints off register: the theme's peach).
//
// A scheme may paint the interface as well as the work: lofisons' own stays
// the default, and a user may choose another in an app's settings.
// interfaceTokens() gives every token the interface reads (the ground, the
// ink, popovers, keys, edges, the misprint, the piano's keys), and
// applyScheme() sets them on an element (:root for the whole app) with its
// light or dark. schemeTokens() gives the short set, for a canvas that reads
// them. Tried first in lowkey's video; first in an interface in Chordination.

/** A scheme in one mode: paper, ink, bands (orange, lilac, green, sky, red) and register. */
export type Scheme = {
  paper: string
  ink: string
  bands: [string, string, string, string, string]
  reg: string
  /** The paper's grain, a tile laid over the ground (the theme's --paper), if the scheme is printed on paper. */
  grain?: string
}

export type SchemeMode = "light" | "dark" | "amoled"
export const SCHEME_MODES: SchemeMode[] = ["light", "dark", "amoled"]

/** A scheme resolved for one mode: what an app paints with. */
export type ResolvedScheme = Scheme & { name: string; dark: boolean }

/** A scheme in its modes: most have a light and a dark; one made for a single light (soft paper, soft carbon) has only that one. */
type Entry = { label: string; light?: Scheme; dark?: Scheme; amoled?: Scheme }

const sch = (paper: string, ink: string, bands: Scheme["bands"], reg: string, grain?: string): Scheme => ({ paper, ink, bands, reg, ...(grain ? { grain } : {}) })

// The paper's grain (scale.css's --paper): one noise tile, its colour and strength in the matrix.
const grainOf = (matrix: string) =>
  `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='320' height='320'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='${matrix}'/></filter><rect width='100%25' height='100%25' filter='url(%23n)'/></svg>")`
/** lofisounds' warm grain, as on the theme's light paper. */
export const GRAIN_PAPER = grainOf("0 0 0 0 .25  0 0 0 0 .18  0 0 0 0 .35  0 0 0 .55 -.17")
/** The same grain in a pale warm speck, for a dark paper. */
export const GRAIN_CARBON = grainOf("0 0 0 0 .95  0 0 0 0 .88  0 0 0 0 .76  0 0 0 .32 -.1")

// For reading and resting the eyes: Chordination's light print (lofisounds'
// sand paper, a dark grey ink, a sand misprint) and its dark twin on a warm
// carbon with the same grain; ultramarine's bands, softened (less chroma,
// nearer the middle), so colour stays but never shouts.
const SOFT_PAPER = sch("#f8ebd5", "#2e2e2e", ["#c1774c", "#9e75a5", "#4b8a67", "#5385b4", "#b65d49"], "#dac8aa", GRAIN_PAPER)
const SOFT_CARBON = sch("#25221f", "#d7d0c4", ["#dea279", "#cda9d2", "#7fbb98", "#8bb6df", "#dc8d7b"], "#423c35", GRAIN_CARBON)

// lofisons' bands as hex (BANDS in templates/shared/bands.ts, measured in OKLCH).
const LOFISONS_BANDS: Scheme["bands"] = ["#fa7c20", "#dca8e4", "#15ad6e", "#51a7f4", "#fb542e"]

/** The schemes with colours of their own. */
export const SCHEMES: Record<string, Entry> = {
  // the theme itself: tokens.json's background, foreground and peach
  lofisons: { label: "lofisons", light: sch("#f8ebd5", "#2119c4", LOFISONS_BANDS, "#f0a48a"), dark: sch("#2119c4", "#fbf1e2", LOFISONS_BANDS, "#f0a48a") },
  softpaper: { label: "Soft paper", light: SOFT_PAPER },
  softcarbon: { label: "Soft carbon", dark: SOFT_CARBON },
  monochrome: {
    label: "Monochrome",
    light: sch("#f2f1ed", "#151515", ["#151515", "#5a5a5a", "#8a8a8a", "#3a3a3a", "#151515"], "#bdbcb8"),
    dark: sch("#161616", "#ededeb", ["#ededeb", "#a9a9a7", "#7a7a78", "#cfcfcd", "#ededeb"], "#4a4a48"),
    amoled: sch("#000000", "#ffffff", ["#ffffff", "#b0b0b0", "#7c7c7c", "#d6d6d6", "#ffffff"], "#3c3c3c"),
  },
  catppuccin: { label: "Catppuccin", light: sch("#eff1f5", "#4c4f69", ["#fe640b", "#8839ef", "#40a02b", "#1e66f5", "#d20f39"], "#dc8a78"), dark: sch("#1e1e2e", "#cdd6f4", ["#fab387", "#cba6f7", "#a6e3a1", "#89b4fa", "#f38ba8"], "#f2cdcd") },
  dracula: { label: "Dracula", light: sch("#fffbeb", "#1f1f1f", ["#a34d14", "#644ac9", "#14710a", "#036a96", "#cb3a2a"], "#a3144d"), dark: sch("#282a36", "#f8f8f2", ["#ffb86c", "#bd93f9", "#50fa7b", "#8be9fd", "#ff5555"], "#ff79c6") },
  // light ink darkened from #3760bf so it reads on its paper
  tokyonight: { label: "Tokyo Night", light: sch("#e1e2e7", "#343b58", ["#b15c00", "#9854f1", "#587539", "#2e7de9", "#f52a65"], "#9854f1"), dark: sch("#1a1b26", "#c0caf5", ["#ff9e64", "#bb9af7", "#9ece6a", "#7aa2f7", "#f7768e"], "#bb9af7") },
  osakajade: { label: "Osaka Jade", light: sch("#eef0e2", "#17352b", ["#a68a0f", "#a24a7a", "#3c7a50", "#2f7566", "#c4372d"], "#63b39b"), dark: sch("#111c18", "#c1c497", ["#e5c736", "#d2689c", "#549e6a", "#2dd5b7", "#ff5345"], "#2dd5b7") },
  everforest: { label: "Everforest", light: sch("#fdf6e3", "#5c6a72", ["#f57d26", "#df69ba", "#8da101", "#3a94c5", "#f85552"], "#dbbc7f"), dark: sch("#2d353b", "#d3c6aa", ["#e69875", "#d699b6", "#a7c080", "#7fbbb3", "#e67e80"], "#dbbc7f") },
  gruvbox: { label: "Gruvbox", light: sch("#fbf1c7", "#3c3836", ["#af3a03", "#8f3f71", "#79740e", "#076678", "#9d0006"], "#d79921"), dark: sch("#282828", "#ebdbb2", ["#fe8019", "#d3869b", "#b8bb26", "#83a598", "#fb4934"], "#fabd2f") },
  atom: { label: "Atom", light: sch("#ffffff", "#4d4d4c", ["#f5871f", "#8959a8", "#718c00", "#4271ae", "#c82829"], "#eab700"), dark: sch("#1d1f21", "#c5c8c6", ["#de935f", "#b294bb", "#b5bd68", "#81a2be", "#cc6666"], "#f0c674") },
  onedark: { label: "One Dark", light: sch("#fafafa", "#383a42", ["#986801", "#a626a4", "#50a14f", "#4078f2", "#e45649"], "#c18401"), dark: sch("#282c34", "#abb2bf", ["#d19a66", "#c678dd", "#98c379", "#61afef", "#e06c75"], "#e5c07b") },
  ayu: { label: "Ayu", light: sch("#fcfcfc", "#5c6166", ["#fa8d3e", "#a37acc", "#86b300", "#399ee6", "#f07171"], "#f2ae49"), dark: sch("#0b0e14", "#bfbdb6", ["#ff8f40", "#d2a6ff", "#aad94c", "#59c2ff", "#f07178"], "#e6b450") },
  nord: { label: "Nord", light: sch("#eceff4", "#2e3440", ["#d08770", "#b48ead", "#a3be8c", "#5e81ac", "#bf616a"], "#88c0d0"), dark: sch("#2e3440", "#eceff4", ["#d08770", "#b48ead", "#a3be8c", "#88c0d0", "#bf616a"], "#81a1c1") },
  // light ink darkened from #657b83 so it reads on its paper
  solarized: { label: "Solarized", light: sch("#fdf6e3", "#475b62", ["#cb4b16", "#6c71c4", "#859900", "#268bd2", "#dc322f"], "#b58900"), dark: sch("#002b36", "#93a1a1", ["#cb4b16", "#6c71c4", "#859900", "#268bd2", "#dc322f"], "#b58900") },
  rosepine: { label: "Rosé Pine", light: sch("#faf4ed", "#575279", ["#ea9d34", "#907aa9", "#286983", "#56949f", "#b4637a"], "#d7827e"), dark: sch("#191724", "#e0def4", ["#f6c177", "#c4a7e7", "#31748f", "#9ccfd8", "#eb6f92"], "#ebbcba") },
  kanagawa: { label: "Kanagawa", light: sch("#f2ecbc", "#545464", ["#cc6d00", "#624c83", "#6f894e", "#4d699b", "#c84053"], "#b35b79"), dark: sch("#1f1f28", "#dcd7ba", ["#ffa066", "#957fb8", "#98bb6c", "#7e9cd8", "#e46876"], "#d27e99") },
}

/** The modes a scheme comes in, for a picker: soft paper only light, soft carbon only dark (and amoled, which gives its dark), the rest all three. */
export const schemeModes = (name: string): SchemeMode[] => {
  const e = SCHEMES[name]
  if (!e) return SCHEME_MODES
  return SCHEME_MODES.filter((m) => (m === "light" ? e.light : e.dark))
}

/** Every scheme as a picker offers them: lofisons first, the famous ones, then the picture's and your own. */
export const SCHEME_ORDER = [...Object.keys(SCHEMES), "picture", "custom"]

// ---- colour arithmetic, on #rrggbb

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const toHex = (c: number[]) => "#" + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")
/** a, moved k of the way towards b. */
export const mixHex = (a: string, b: string, k: number) => {
  const x = channels(a)
  const y = channels(b)
  return toHex(x.map((v, i) => v + (y[i] - v) * k))
}
const luminance = (hex: string) => {
  const [r, g, b] = channels(hex).map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
/** WCAG's contrast between two colours, 1 to 21. */
export const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

// ---- the picture's

/** A picture's scheme: light (its lightest colour the paper, its darkest the ink) and dark (the other way round). */
export type PictureScheme = { light: Scheme; dark: Scheme }

const lum = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]

/**
 * A picture's scheme from its pixels (RGBA, as getImageData gives them; read
 * it small, 48 × 48 is plenty): seven colours by k-means, started on a fan of
 * lightnesses; the lightest and the darkest are the paper and the ink, the
 * others, most saturated first, the bands, the reddest of them the red.
 */
export function paletteOf(rgba: ArrayLike<number>): PictureScheme {
  const px: number[][] = []
  for (let i = 0; i + 3 < rgba.length; i += 4) if (rgba[i + 3] > 127) px.push([rgba[i], rgba[i + 1], rgba[i + 2]])
  if (!px.length) return { light: SCHEMES.lofisons.light!, dark: SCHEMES.lofisons.dark! }
  px.sort((a, b) => lum(a) - lum(b))
  const K = 7
  let cs = Array.from({ length: K }, (_, k) => [...px[Math.floor(((k + 0.5) / K) * px.length)]])
  let counts = new Array<number>(K).fill(0)
  for (let it = 0; it < 8; it++) {
    const acc = cs.map(() => [0, 0, 0, 0])
    for (const p of px) {
      let best = 0
      let bd = Infinity
      cs.forEach((q, k) => {
        const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2
        if (d < bd) {
          bd = d
          best = k
        }
      })
      const a = acc[best]
      a[0] += p[0]
      a[1] += p[1]
      a[2] += p[2]
      a[3]++
    }
    cs = acc.map((a, k) => (a[3] ? [a[0] / a[3], a[1] / a[3], a[2] / a[3]] : cs[k]))
    counts = acc.map((a) => a[3])
  }
  const all = cs.map((c, k) => ({ hex: toHex(c), n: counts[k], l: lum(c), s: Math.max(...c) - Math.min(...c) })).filter((x) => x.n > 0)
  const byL = [...all].sort((a, b) => a.l - b.l)
  const dark = byL[0].hex
  const light = byL[byL.length - 1].hex
  const accents = all
    .filter((x) => x.hex !== dark && x.hex !== light)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.hex)
  while (accents.length < 5) accents.push(mixHex(dark, light, 0.3 + accents.length * 0.12))
  const bands = accents.slice(0, 5) as Scheme["bands"]
  const red = accents.find((h) => {
    const [r, g, b] = channels(h)
    return r > g + 30 && r > b
  })
  if (red) bands[4] = red
  return { light: { paper: light, ink: dark, bands, reg: bands[0] }, dark: { paper: dark, ink: light, bands, reg: bands[0] } }
}

// ---- your own

/** Your own scheme's three colours. */
export type CustomScheme = { paper: string; ink: string; accent: string }
export const CUSTOM: CustomScheme = { paper: "#f8ebd5", ink: "#2119c4", accent: "#fb542e" }

const custom = ({ paper, ink, accent }: CustomScheme): Scheme => ({
  paper,
  ink,
  reg: mixHex(accent, paper, 0.35),
  bands: [accent, mixHex(accent, ink, 0.5), mixHex(ink, paper, 0.45), ink, accent],
})

/**
 * The scheme a name gives in a mode. The picture's needs its palette (else
 * lofisons), your own its three colours (the same in either mode); amoled is
 * monochrome's alone, the others give their dark; an unknown name is lofisons.
 */
export function resolveScheme(name: string, mode: SchemeMode, o: { custom?: Partial<CustomScheme>; picture?: PictureScheme | null } = {}): ResolvedScheme {
  const dark = mode !== "light"
  let scheme: Scheme
  if (name === "custom") scheme = custom({ ...CUSTOM, ...o.custom })
  else if (name === "picture") scheme = (o.picture ?? SCHEMES.lofisons)[dark ? "dark" : "light"]!
  else {
    const e = SCHEMES[name] ?? SCHEMES.lofisons
    // a scheme made for one light alone gives that one in any mode
    scheme = (mode === "amoled" && e.amoled) || (dark ? e.dark ?? e.light : e.light ?? e.dark)!
  }
  return { ...scheme, name: `${name}:${mode}`, dark }
}

/**
 * A scheme as the theme's token names (tokens.json), for a canvas that reads
 * them or a sheet that scopes them to the work: the ground and its ink, the
 * ink as three numbers, the register as peach, and each band.
 */
export function schemeTokens(r: ResolvedScheme): Record<string, string> {
  const [orange, lilac, green, sky, red] = r.bands
  return {
    "color-scheme": r.dark ? "dark" : "light",
    background: r.paper,
    foreground: r.ink,
    "muted-foreground": mixHex(r.ink, r.paper, 0.3),
    border: mixHex(r.ink, r.paper, 0.75),
    "ink-rgb": channels(r.ink).join(" "),
    paper: r.grain ?? "none",
    peach: r.reg,
    "band-orange": orange,
    "band-lilac": lilac,
    "band-green": green,
    "band-sky": sky,
    "band-red": red,
  }
}

/**
 * A scheme as every colour token the interface reads (theme-plain.css's
 * names, without the leading --): the ground, card and popover; the ink as
 * foreground, primary, accent, input, ring and invert; the paper on them;
 * the washes, the edge, the register (peach, which the misprint prints in),
 * stop in the scheme's red, and the piano's keys. The shape of the print
 * (edges, square, the four faces) is the theme's whatever the scheme.
 */
export function interfaceTokens(r: ResolvedScheme): Record<string, string> {
  const { paper, ink } = r
  const red = r.bands[4]
  const wash = mixHex(paper, ink, 0.07)
  const tokens: Record<string, string> = {
    ...schemeTokens(r),
    card: paper,
    "card-foreground": ink,
    popover: r.dark ? mixHex(paper, ink, 0.06) : mixHex(paper, "#ffffff", 0.35),
    "popover-foreground": ink,
    primary: ink,
    "primary-foreground": paper,
    secondary: wash,
    "secondary-foreground": ink,
    muted: wash,
    accent: ink,
    "accent-foreground": paper,
    destructive: red,
    "destructive-foreground": red,
    border: mixHex(ink, paper, 0.8),
    input: ink,
    ring: ink,
    invert: ink,
    "invert-foreground": paper,
    "piano-key-white": r.dark ? ink : mixHex(paper, "#ffffff", 0.4),
    "piano-key-black": r.dark ? mixHex(paper, ink, 0.12) : ink,
    "misprint-ink": r.reg,
    // a drawn thing's shade (a knob's face): the theme's is a pale ink on paper, a deeper paper in the dark
    shade: mixHex(paper, ink, 0.22),
  }
  if (!r.grain) tokens["paper-edge"] = "none"
  return tokens
}

/** What applyScheme sets on an element's style, to be undone by clearScheme. */
type Styled = { style: { setProperty(name: string, value: string): void; removeProperty(name: string): void }; classList?: { toggle(name: string, on?: boolean): void } }

/**
 * Paint an element in a scheme: its interface tokens as custom properties,
 * color-scheme, and on :root the theme's .dark or .light class so every part
 * that selects on it follows. Call clearScheme to return to the theme.
 */
export function applyScheme(el: Styled, r: ResolvedScheme): void {
  for (const [name, value] of Object.entries(interfaceTokens(r))) {
    if (name === "color-scheme") el.style.setProperty("color-scheme", value)
    else el.style.setProperty(`--${name}`, value)
  }
  el.classList?.toggle("dark", r.dark)
  el.classList?.toggle("light", !r.dark)
}

/** Take a scheme off an element: the theme's own tokens hold again. */
export function clearScheme(el: Styled): void {
  el.style.removeProperty("color-scheme")
  for (const name of Object.keys(interfaceTokens(resolveScheme("lofisons", "dark")))) el.style.removeProperty(`--${name}`)
  el.style.removeProperty("--paper-edge")
}

// ---- the user's choice (2.0.5): what an app's settings keep and paint

/** A mode as a user picks it: the system's light or dark, or one held. */
export type ChoiceMode = "system" | SchemeMode

/**
 * The interface's scheme as a user chooses it in an app's settings. The
 * picture's and your own paint the interface as any other does; their
 * colours travel with the choice (and stay in it while another scheme is
 * chosen, so going back finds them).
 */
export type SchemeChoice = { scheme: string; mode: ChoiceMode; custom?: CustomScheme; picture?: PictureScheme }

/** The default: lofisons' theme, following the system's light or dark. */
export const THEME_CHOICE: SchemeChoice = { scheme: "lofisons", mode: "system" }

/** Where an app keeps the choice, with its paint for the first frame (localStorage). */
export const SCHEME_KEY = "lofisons-scheme"

/**
 * The modes a picker offers for a scheme: the system's first when it has a
 * light and a dark, then those it has; amoled only where it has one of its
 * own (monochrome). Soft paper is light alone, soft carbon dark alone; the
 * picture's has both; your own is the one light its paper is.
 */
export function choiceModes(name: string, o: { custom?: CustomScheme } = {}): ChoiceMode[] {
  if (name === "picture") return ["system", "light", "dark"]
  if (name === "custom") return [isDarkPaper((o.custom ?? CUSTOM).paper) ? "dark" : "light"]
  const e = SCHEMES[name] ?? SCHEMES.lofisons
  const modes: ChoiceMode[] = []
  if (e.light && e.dark) modes.push("system")
  if (e.light) modes.push("light")
  if (e.dark) modes.push("dark")
  if (e.amoled) modes.push("amoled")
  return modes
}

const HEX = /^#[0-9a-f]{6}$/i
const isDarkPaper = (paper: string) => lum(channels(paper)) < 128

/** Your own colours, when they are three #rrggbb. */
function soundCustom(v: unknown): CustomScheme | undefined {
  const c = v as Partial<CustomScheme> | null
  return c && HEX.test(c.paper ?? "") && HEX.test(c.ink ?? "") && HEX.test(c.accent ?? "") ? { paper: c.paper!, ink: c.ink!, accent: c.accent! } : undefined
}

/** A picture's palette, when both its lights have a paper, an ink, a register and five bands. */
function soundPicture(v: unknown): PictureScheme | undefined {
  const p = v as Partial<PictureScheme> | null
  const ok = (x: Partial<Scheme> | undefined) =>
    !!x && HEX.test(x.paper ?? "") && HEX.test(x.ink ?? "") && HEX.test(x.reg ?? "") && Array.isArray(x.bands) && x.bands.length === 5 && x.bands.every((b) => HEX.test(b))
  return p && ok(p.light) && ok(p.dark) ? (p as PictureScheme) : undefined
}

/**
 * A choice made sound, from whatever was kept: an unknown scheme is lofisons,
 * and so is the picture's without a picture or your own without its three
 * colours; a mode the scheme lacks is its first.
 */
export function readChoice(v: unknown): SchemeChoice {
  const o = (v && typeof v === "object" ? v : {}) as Partial<SchemeChoice>
  const custom = soundCustom(o.custom)
  const picture = soundPicture(o.picture)
  const known = typeof o.scheme === "string" && (SCHEMES[o.scheme] || (o.scheme === "custom" && custom) || (o.scheme === "picture" && picture))
  const scheme = known ? (o.scheme as string) : "lofisons"
  const modes = choiceModes(scheme, { custom })
  const mode = modes.includes(o.mode as ChoiceMode) ? (o.mode as ChoiceMode) : modes[0]
  return { scheme, mode, ...(custom && { custom }), ...(picture && { picture }) }
}

/** The lights a picker offers above its cards: the system's, light, dark. AMOLED is a dark (2.0.8): a card among the dark schemes. */
export const PICKER_MODES: ChoiceMode[] = ["system", "light", "dark"]

/** Schemes printed in one light alone, and the one printed in the other: soft paper and soft carbon. */
export const SCHEME_PAIRS: Record<string, string> = { softpaper: "softcarbon", softcarbon: "softpaper" }

/**
 * The schemes a picker lists under a light, in SCHEME_ORDER: only those
 * printed in it, so soft paper is never offered in the dark nor soft carbon
 * in the light, and neither under the system's (one light cannot follow it).
 * The picture's once there is one (`picture: true`); your own in the light
 * its paper is.
 */
export function schemesIn(mode: ChoiceMode, o: { custom?: CustomScheme; picture?: unknown } = {}): string[] {
  return SCHEME_ORDER.filter((n) => (n !== "picture" || !!o.picture) && choiceModes(n, o).includes(mode))
}

/**
 * The choice with another light: the same scheme when it is printed in it,
 * else its pair (soft paper ↔ soft carbon), else the first scheme of that
 * light (lofisons; monochrome for amoled). The picture and your colours stay.
 */
export function withMode(choice: SchemeChoice, mode: ChoiceMode): SchemeChoice {
  const c = readChoice(choice)
  const o = { custom: c.custom, picture: c.picture }
  const pair = SCHEME_PAIRS[c.scheme]
  const scheme = choiceModes(c.scheme, o).includes(mode) ? c.scheme
    : pair && choiceModes(pair).includes(mode) ? pair
    : schemesIn(mode, o).find((n) => n !== "custom" && n !== "picture") ?? "lofisons"
  return readChoice({ ...c, scheme, mode })
}

// ---- the picker (2.0.8): what every app's picker shows, the same words in every app and language

/** The light a choice is shown under in a picker: AMOLED is one of the darks. */
export const pickerMode = (choice: SchemeChoice): ChoiceMode => {
  const m = readChoice(choice).mode
  return m === "amoled" ? "dark" : m
}

/** A card of the picker: the choice it makes, and its name (never translated: a scheme's name is a name). */
export type PickerCard = { id: string; label: string; choice: SchemeChoice }

/** Your own scheme's name, the picture's, and AMOLED's, as every picker prints them. */
export const CARD_LABELS: Record<string, string> = { custom: "Your own", picture: "From a picture", amoled: "AMOLED" }

/**
 * The cards a picker shows under a light, in order: the named schemes
 * printed in it (soft paper only under light, soft carbon only under dark,
 * neither under the system's); under dark, AMOLED (monochrome's pure black)
 * right after Monochrome; your own once it has been made (under any light: it
 * is painted in the light its paper is); the picture's only in an app that
 * offers pictures (`pictures`), once there is one.
 */
export function pickerCards(choice: SchemeChoice, mode: ChoiceMode, o: { pictures?: boolean } = {}): PickerCard[] {
  const c = readChoice(choice)
  const keep = { ...(c.custom && { custom: c.custom }), ...(c.picture && { picture: c.picture }) }
  const cards: PickerCard[] = []
  for (const n of Object.keys(SCHEMES)) {
    if (!choiceModes(n).includes(mode)) continue
    cards.push({ id: n, label: SCHEMES[n].label, choice: readChoice({ ...keep, scheme: n, mode }) })
    if (mode === "dark" && SCHEMES[n].amoled) cards.push({ id: "amoled", label: CARD_LABELS.amoled, choice: readChoice({ ...keep, scheme: n, mode: "amoled" }) })
  }
  if (o.pictures && c.picture) cards.push({ id: "picture", label: CARD_LABELS.picture, choice: readChoice({ ...keep, scheme: "picture", mode: mode === "amoled" ? "dark" : mode }) })
  if (c.custom) cards.push({ id: "custom", label: CARD_LABELS.custom, choice: readChoice({ ...keep, scheme: "custom" }) })
  return cards
}

/** Whether a card is the one chosen. */
export function cardOn(card: PickerCard, choice: SchemeChoice): boolean {
  const c = readChoice(choice)
  if (card.id === "amoled") return c.scheme === card.choice.scheme && c.mode === "amoled"
  if (c.mode === "amoled" && SCHEMES[c.scheme]?.amoled) return false
  return card.id === c.scheme
}

/** A choice's name as a picker's summary prints it: the scheme's name, AMOLED's, your own's or the picture's. */
export function choiceLabel(choice: SchemeChoice): string {
  const c = readChoice(choice)
  if (c.mode === "amoled" && SCHEMES[c.scheme]?.amoled) return `${SCHEMES[c.scheme].label} ${CARD_LABELS.amoled}`
  return SCHEMES[c.scheme]?.label ?? CARD_LABELS[c.scheme] ?? c.scheme
}

/** Your own scheme with one colour changed, chosen, in the light its paper is. */
export function withCustom(choice: SchemeChoice, change: Partial<CustomScheme>): SchemeChoice {
  const c = readChoice(choice)
  return readChoice({ ...c, scheme: "custom", custom: { ...CUSTOM, ...c.custom, ...change } })
}

/** How well your own ink reads on its paper, for the editor: the ratio, and whether it reads (4.5 : 1). */
export function customReads(custom: CustomScheme): { ratio: number; reads: boolean } {
  const ratio = contrast(custom.paper, custom.ink)
  return { ratio, reads: ratio >= 4.5 }
}

/** How the interface is painted: light or dark, and the tokens to set (null: the theme's own sheet holds). */
export type Paint = { dark: boolean; tokens: Record<string, string> | null }

/**
 * The paint of a choice under the system's light or dark. lofisons is the
 * theme sheet itself (only its class, so its grain, shade and vignette are
 * exact); any other scheme its interface tokens.
 */
export function paintOf(choice: SchemeChoice, systemDark: boolean): Paint {
  const { scheme, mode, custom, picture } = readChoice(choice)
  const m: SchemeMode = mode === "system" ? (systemDark ? "dark" : "light") : mode
  if (scheme === "lofisons") return { dark: m !== "light", tokens: null }
  const r = resolveScheme(scheme, m, { custom, picture })
  return { dark: r.dark, tokens: interfaceTokens(r) }
}

/** Paint an element (:root for the whole app): the theme's class, and the scheme's tokens or none. */
export function paint(el: Styled, p: Paint): void {
  clearScheme(el)
  if (p.tokens)
    for (const [name, value] of Object.entries(p.tokens)) el.style.setProperty(name === "color-scheme" ? name : `--${name}`, value)
  else el.style.setProperty("color-scheme", p.dark ? "dark" : "light")
  el.classList?.toggle("dark", p.dark)
  el.classList?.toggle("light", !p.dark)
}

/** What is kept under SCHEME_KEY: the choice and its paint in either light, so the first frame is painted before any module loads. */
export type KeptScheme = SchemeChoice & { light: Paint; dark: Paint }

/** The choice with its two paints, to keep (JSON) under SCHEME_KEY. */
export function keepChoice(choice: SchemeChoice): KeptScheme {
  const c = readChoice(choice)
  return { ...c, light: paintOf(c, false), dark: paintOf(c, true) }
}

/**
 * The first frame's paint, as a classic script in <head> runs it before the
 * page is drawn (copy its body in; it needs nothing else). Reads what
 * keepChoice kept, picks the paint for the system's light or dark, and sets
 * it on <html>; with nothing kept, the system's class alone.
 */
export const FIRST_PAINT = `(function(){var r=document.documentElement,d=matchMedia("(prefers-color-scheme: dark)").matches,p=null;try{var k=JSON.parse(localStorage.getItem("${SCHEME_KEY}")||"null");p=k&&k[d?"dark":"light"]}catch(e){}p=p||{dark:d,tokens:null};var t=p.tokens||{};for(var n in t)r.style.setProperty(n==="color-scheme"?n:"--"+n,t[n]);if(!p.tokens)r.style.setProperty("color-scheme",p.dark?"dark":"light");r.classList.toggle("dark",p.dark);r.classList.toggle("light",!p.dark)})();`

/** A store's half (localStorage, or a stand-in in a test). */
type Store = { getItem(k: string): string | null; setItem(k: string, v: string): void }

/** The choice kept in a store, made sound; the default when there is none. */
export function loadChoice(store?: Store): SchemeChoice {
  try {
    // reading localStorage itself may throw (a sandboxed frame): inside the try
    return readChoice(JSON.parse((store ?? globalThis.localStorage)?.getItem(SCHEME_KEY) ?? "null"))
  } catch {
    return THEME_CHOICE
  }
}

/** Keep a choice in a store, with its paints for the first frame. */
export function saveChoice(choice: SchemeChoice, store?: Store): void {
  try {
    ;(store ?? globalThis.localStorage)?.setItem(SCHEME_KEY, JSON.stringify(keepChoice(choice)))
  } catch {
    /* private mode: for this visit only */
  }
}

/**
 * Keep an element painted in a choice: now, and again whenever the system
 * changes its light or dark. `set` paints (and keeps) another choice; `stop`
 * stops following the system. `systemDark` stands in for matchMedia in a test.
 */
export function followScheme(
  el: Styled,
  choice: SchemeChoice = loadChoice(),
  o: { keep?: boolean; media?: { matches: boolean; addEventListener(t: "change", f: () => void): void; removeEventListener(t: "change", f: () => void): void } } = {},
) {
  const media = o.media ?? globalThis.matchMedia?.("(prefers-color-scheme: dark)")
  let current = readChoice(choice)
  const repaint = () => paint(el, paintOf(current, !!media?.matches))
  media?.addEventListener("change", repaint)
  repaint()
  return {
    get: () => current,
    set(next: SchemeChoice) {
      current = readChoice(next)
      if (o.keep !== false) saveChoice(current)
      repaint()
    },
    stop: () => media?.removeEventListener("change", repaint),
  }
}
