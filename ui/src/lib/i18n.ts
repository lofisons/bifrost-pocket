// Words. English first; other languages are a table from the English words.
import { reactive } from "./store";
// What an instrument calls its parts (bpm, loop, filter, mute, fx) stays in
// English in every language; messages and actions are translated.

const ES: Record<string, string> = {
  // effects
  "fx": "fx",
  "master fx": "fx del máster",
  "before the fader": "antes del fader",
  "before the lo-fi": "antes del lo-fi",
  "on": "encendido",
  "bypassed": "apagado",
  "alt and an arrow move it": "alt y una flecha lo mueven",
  "add an effect": "añade un efecto",
  "echo": "eco",
  "pitch": "tono",
  "fine": "fino",
  "mode": "modo",
  "grain": "grano",
  "feedback": "realimentación",
  "width": "anchura",
  "mix": "mezcla",
  "time": "tiempo",
  "sync": "al tempo",
  "tone": "color",
  "wobble": "vaivén",
  "drive": "saturación",
  "ping pong": "ping pong",
  "tape": "cinta",
  "warmth": "calidez",
  "vinyl": "vinilo",
  "crush": "crush",
  "age": "edad",
  "volume": "volumen",
  // the status line
  "touch to wake the sound": "toca para despertar el sonido",
  "recording · play the pads": "grabando · toca los pads",
  "playing the timeline": "sonando el timeline",
  playing: "sonando",
  stopped: "detenido",
  recording: "grabando",
  "click: play · double: open · hold: more": "clic: tocar · doble: abrir · mantener: más",
  "touch + to begin": "toca + para empezar",
  "count in": "cuenta",
  rendering: "renderizando",
  "loading the engine": "cargando el motor",
  undo: "deshacer",
  undid: "deshecho",
  hints: "pistas",
  "hints: touch a part to see what it does": "pistas: toca una parte para ver qué hace",
  words: "palabras",
  redid: "rehecho",
  // the mix's notes
  "listening…": "escuchando…",
  aiming: "se busca",
  "nothing to fix": "nada que arreglar",
  // start a beat
  empty: "vacío",
  "drums, a bass, an air and a piano, ready": "batería, un bajo, un aire y un piano, listos",
  "pick a style and hear it at once, or start empty": "elige un estilo y óyelo al momento, o empieza vacío",
  start: "empezar",
  "another instrument": "otro instrumento",
  // the shelf of loops
  "start from a loop": "empezar desde un loop",
  "find: lo-fi, four on the floor, blues…": "buscar: lo-fi, four on the floor, blues…",
  all: "todo",
  main: "principal",
  variation: "variación",
  fill: "redoble",
  intro: "intro",
  bass: "bajo",
  arp: "arpegio",
  lead: "melodía",
  "touch one to hear it": "toca uno para oírlo",
  next: "otro",
  // controllers
  controllers: "controladores",
  "right click or hold a knob, a pad or play, choose learn, then move a knob or press a key": "clic derecho o mantén una perilla, un pad o play, elige aprender y mueve una perilla o pulsa una tecla",
  connected: "conectado",
  "not connected": "no conectado",
  learned: "aprendidos",
  import: "importar",
  learn: "aprender",
  forget: "olvidar",
  "move a knob or press a key": "mueve una perilla o pulsa una tecla",
  // the tuner
  tuner: "afinador",
  instrument: "instrumento",
  string: "cuerda",
  "play a string": "toca una cuerda",
  "in tune": "afinada",
  tighten: "tensa",
  loosen: "afloja",
  "reference tone": "tono de referencia",
  "the microphone was refused → allow it in the system's settings, then open the tuner again": "se negó el micrófono → permítelo en los ajustes del sistema y abre el afinador otra vez",
  redo: "rehacer",
  // loops
  section: "sección",
  new: "nueva",
  copy: "copiar",
  delete: "borrar",
  "new track": "pista nueva",
  drums: "batería",
  keys: "teclas",
  // inside a track
  capture: "capturar",
  notes: "notas",
  sound: "sonido",
  "showing bar": "viendo compás",
  follow: "seguir",
  note: "nota",
  chords: "acordes",
  off: "no",
  edit: "editar",
  level: "nivel",
  chance: "azar",
  repeat: "repetir",
  "play the row": "tocar la fila",
  "copy to the next empty row": "copiar a la siguiente fila vacía",
  "copy to the next free row": "copiar a la siguiente fila libre",
  "clear the row": "vaciar la fila",
  "there is no empty section left to copy into": "no queda una sección vacía donde copiar",
  "An instrument for sketching beats.": "Un instrumento para bocetar beats.",
  "start a beat": "empezar un beat",
  "an empty set: drums, a bass, an air and a piano, ready": "un set vacío: batería, un bajo, un aire y un piano, listos",
  "listen first": "escuchar primero",
  "a finished piece, to hear what it does and take apart": "una pieza terminada, para oír lo que hace y desarmarla",
  "a pad you play gets a lane of its own": "un pad que toques tendrá su propio carril",
  "a beat to start from": "un beat para empezar",
  "hats over it": "hats encima",
  "add to the end": "añadir al final",
  "there are no loops yet → make one in loops": "aún no hay loops → haz uno en loops",
  rename: "renombrar",
  loop: "loop",
  open: "abrir",
  "delete loop": "borrar loop",
  unmute: "quitar mute",
  move: "transportar",
  harmony: "armonizar",
  octave: "octava",
  above: "arriba",
  below: "abajo",
  "add a": "añadir",
  "3rd": "3ra",
  "4th": "4ta",
  "5th": "5ta",
  "6th": "6ta",
  oct: "8va",
  copied: "copiado",
  paste: "pegar",
  snap: "ajustar",
  clear: "vaciar",
  "forget knob moves": "olvidar movimientos",
  remove: "quitar",
  // sound
  yours: "tuyos",
  "from the tracks": "de las pistas",
  "synth kits": "kits sintéticos",
  "play it": "tocarlo",
  "across the keys": "en el teclado",
  "as grains": "en granos",
  "sliced on the pads": "troceado en los pads",
  "from a file": "desde un archivo",
  "record the microphone": "grabar el micrófono",
  "stop and keep": "parar y conservar",
  "up to twenty seconds; it replaces this track's sound": "hasta veinte segundos; reemplaza el sonido de esta pista",
  "remove track": "quitar pista",
  "open the sound": "abrir el sonido",
  // timeline
  "add a row": "añadir fila",
  "no loops yet": "aún no hay loops",
  "remove clip": "quitar clip",
  none: "no",
  export: "exportar",
  // export
  close: "cerrar",
  what: "qué",
  as: "como",
  "the timeline": "el timeline",
  "the mix": "la mezcla",
  "one file per track": "un archivo por pista",
  row: "fila",
  "as a loop": "como loop",
  // set
  sets: "sets",
  "new set": "set nuevo",
  "open a file": "abrir un archivo",
  "save this set to a file": "guardar este set en un archivo",
  "listen to a demo": "escucha una demo",
  "this set": "este set",
  metronome: "metrónomo",
  "snap to the grid": "ajustar a la rejilla",
  "this device": "este dispositivo",
  dark: "oscuro",
  paper: "papel",
  "how to play": "cómo se toca",
  output: "salida",
  "no controller": "sin controlador",
  "remove for good": "quitar para siempre",
  keep: "conservar",
  language: "idioma",
  now: "ahora",
  // things that go wrong
  "copy a loop first": "copia un loop primero",
  "choose something to export": "elige qué exportar",
  "this row has no loops": "esta fila no tiene loops",
  "there was nothing to render": "no había nada que renderizar",
  "the timeline is empty → place loops on it first, or export the row": "el timeline está vacío → coloca loops en él, o exporta la fila",
  "that file could not be read as sound → try a WAV or an MP3": "ese archivo no se pudo leer como sonido → prueba un WAV o un MP3",
  "the microphone is not available here → use a file": "aquí no hay micrófono → usa un archivo",
  "the recording could not be read": "la grabación no se pudo leer",
  "that file is neither a set nor a sound": "ese archivo no es un set ni un sonido",
  "the demo could not be loaded": "la demo no se pudo cargar",
  "that set could not be copied": "ese set no se pudo copiar",
  "this browser would not keep the set → save it to a file": "este navegador no pudo conservar el set → guárdalo en un archivo",
};

// English until a person chooses another language in `set`. The instrument's
// own words stay English in every language, so following the device's
// language on its own left a screen that read as English with stray words.
function first(): string {
  try {
    const kept = localStorage.getItem("mjolnir.lang.chosen");
    if (kept) return kept;
  } catch {
    /* private window */
  }
  return "en";
}

export const lang = reactive({ code: first() });

export function setLang(code: string): void {
  lang.code = code;
  document.documentElement.lang = code;
  try {
    localStorage.setItem("mjolnir.lang.chosen", code);
  } catch {
    /* private window */
  }
}

/** The words for this language (the English ones when there are no others). */
export function tx(words: string): string {
  return lang.code === "es" ? (ES[words] ?? words) : words;
}

export const KEYS = Object.keys(ES);
