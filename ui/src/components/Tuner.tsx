// The tuner: a view of its own over the face. It takes the microphone while
// it is open (the song stops) and gives it back when it closes. The note,
// the string and how far off it is, on a ruler of ±50 cents.
import { useEffect, useRef, useState } from "react";
import { app, act, engine } from "../lib/app";
import { NOTE_NAMES, type Tuning } from "../lib/api";
import { lang, tx } from "../lib/i18n";
import Knob from "./kit/Knob";
import "./Tuner.css";

const KEY = "mjolnir.tuner";
const name = (midi: number) => NOTE_NAMES[midi % 12].replace("#", "♯").toLowerCase();

type Settings = { instrument: number; string: number | null; a4: number; tone: boolean; level: number };

export default function Tuner() {
  const [tunings, setTunings] = useState<Tuning[]>([]);
  const [instrument, setInstrument] = useState(0);
  const [string, setString] = useState<number | null>(null);
  const [a4, setA4] = useState(440);
  const [tone, setTone] = useState(false);
  const [level, setLevel] = useState(0.35);
  const [refused, setRefused] = useState("");

  const reading = app.status?.tuner;
  const heard = !!reading && reading.hz > 0;
  const strings = tunings[instrument]?.notes ?? [];
  const inTune = heard && Math.abs(reading!.cents) <= 5;

  // what is sent is always the latest, as Svelte's state read it
  const now = useRef<Settings>({ instrument, string, a4, tone, level });
  now.current = { instrument, string, a4, tone, level };
  function send(changed: Partial<Settings> = {}) {
    const s = (now.current = { ...now.current, ...changed });
    const { instrument, string, a4, tone, level } = s;
    void act({ type: "tuner", on: true, instrument, string, a4, tone, level });
    try {
      localStorage.setItem(KEY, JSON.stringify({ instrument, a4, level }));
    } catch {
      /* private window */
    }
  }

  useEffect(() => {
    void (async () => {
      try {
        const kept = JSON.parse(localStorage.getItem(KEY) ?? "null");
        if (kept) {
          const { instrument, a4, level } = kept;
          setInstrument(instrument);
          setA4(a4);
          setLevel(level);
          now.current = { ...now.current, instrument, a4, level };
        }
      } catch {
        /* first time */
      }
      setTunings((await act<Tuning[]>({ type: "tunings" })) ?? []);
      send();
      try {
        await engine.listen();
      } catch {
        setRefused(tx("the microphone was refused → allow it in the system's settings, then open the tuner again"));
      }
    })();
    return () => {
      engine.stopListening();
      void act({ type: "tuner", on: false });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A4 is kept when it is changed (a native change, not every keystroke)
  const a4Input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const el = a4Input.current!;
    const change = () => send();
    el.addEventListener("change", change);
    return () => el.removeEventListener("change", change);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="tuner" data-s="Tuner" data-mjolnir="tuner" role="dialog" aria-label="tuner">
      <header>
        <select
          data-mjolnir="tuner-instrument"
          aria-label={tx("instrument")}
          value={instrument}
          onChange={(e) => {
            const v = Number(e.currentTarget.value);
            setInstrument(v);
            setString(null);
            send({ instrument: v, string: null });
          }}
        >
          {tunings.map((t, i) => (
            <option key={i} value={i}>
              {lang.code === "es" ? t.es : t.en}
            </option>
          ))}
        </select>
        <button className="plain" data-mjolnir="tuner-close" aria-label={tx("close")} onClick={() => (app.tuning = false)}>
          ×
        </button>
      </header>

      {refused && <p className="refused">{refused}</p>}

      <div className="reading" data-mjolnir="tuner-reading" data-in-tune={inTune ? "" : undefined} data-heard={heard ? "" : undefined}>
        <span className="note" data-mjolnir="tuner-note">
          {heard ? name(reading!.note) : "–"}
        </span>
        <span className="cents">{heard ? `${reading!.cents > 0 ? "+" : ""}${reading!.cents.toFixed(0)} ct` : tx("play a string")}</span>
        <div className="ruler" aria-hidden="true">
          {[-50, -25, 0, 25, 50].map((c) => (
            <span key={c} className="tick" style={{ left: `${50 + c}%` }}></span>
          ))}
          {heard && <span className="needle" style={{ left: `${50 + Math.max(-50, Math.min(50, reading!.cents))}%` }}></span>}
        </div>
        <span className="verdict">{inTune ? tx("in tune") : heard ? (reading!.cents < 0 ? tx("tighten") : tx("loosen")) : ""}</span>
      </div>

      <div className="strings" role="group" aria-label={tx("string")}>
        <button
          data-mjolnir="tuner-string-auto"
          aria-pressed={string === null}
          onClick={() => {
            setString(null);
            send({ string: null });
          }}
        >
          auto
        </button>
        {strings.map((n, i) => (
          <button
            key={i}
            data-mjolnir="tuner-string"
            aria-pressed={string === i || (string === null && heard && reading!.string === i)}
            onClick={() => {
              setString(i);
              send({ string: i });
            }}
          >
            {name(n)}
          </button>
        ))}
      </div>

      <div className="more">
        <label className="a4">
          A4{" "}
          <input
            ref={a4Input}
            data-mjolnir="tuner-a4"
            type="number"
            min="430"
            max="450"
            step="1"
            value={a4 ?? ""}
            onChange={(e) => {
              const v = e.currentTarget.value === "" ? (null as unknown as number) : Number(e.currentTarget.value);
              setA4(v);
              now.current = { ...now.current, a4: v };
            }}
          />{" "}
          Hz
        </label>
        <button
          data-mjolnir="tuner-tone"
          aria-pressed={tone}
          onClick={() => {
            setTone(!tone);
            send({ tone: !tone });
          }}
        >
          {tx("reference tone")}
        </button>
        <Knob
          size={32}
          name="tuner-tone-level"
          value={level}
          label={tx("level")}
          reset={0.35}
          onchange={(v) => {
            setLevel(v);
            send({ level: v });
          }}
        />
      </div>
    </div>
  );
}
