// The tuner: a view of its own over the face. It takes the microphone while
// it is open (the song stops) and gives it back when it closes. The note,
// the string and how far off it is, on a ruler of ±50 cents.
import { useEffect, useRef, useState } from "react";
import { app, act, engine } from "../lib/app";
import { NOTE_NAMES, type Tuning } from "../lib/api";
import { lang, tx } from "../lib/i18n";
import Knob from "./kit/Knob";
import { Tuner as LofiTuner } from "./lofisounds/react/Tuner";
import "./Tuner.css";
import { Card, CardHeader, NumberBox } from "./lofisounds/react/ui";
import { Button } from "./kit/Button";
import Choose from "./kit/Choose";

const KEY = "mjolnir.tuner";
const name = (midi: number) => NOTE_NAMES[midi % 12].replace("#", "♯").toLowerCase();
// the pitch the engine hears, read again each frame while the tuner is open
const PITCH = {
  getSnapshot: () => {
    const r = app.status?.tuner;
    return { hz: r && r.hz > 0 ? r.hz : null };
  },
  subscribe: (wake: () => void) => {
    let raf = 0;
    const tick = () => {
      wake();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  },
};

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

  return (
    <Card className="tuner" data-s="Tuner" data-pocket="tuner" role="region" aria-label="tuner">
      <CardHeader>
        <Choose
          name="tuner-instrument"
          label={tx("instrument")}
          value={String(instrument)}
          options={tunings.map((t, i) => ({ value: String(i), label: lang.code === "es" ? t.es : t.en }))}
          onChange={(value) => {
            const v = Number(value);
            setInstrument(v);
            setString(null);
            send({ instrument: v, string: null });
          }}
        />
        <Button variant="ghost" className="plain" data-pocket="tuner-close" aria-label={tx("close")} onClick={() => (app.tuning = false)}>
          ×
        </Button>
      </CardHeader>

      {refused && <p className="refused">{refused}</p>}

      <div className="reading" data-pocket="tuner-reading" data-in-tune={inTune ? "" : undefined} data-heard={heard ? "" : undefined}>
        <LofiTuner source={PITCH} reference={a4 || 440} idle={tx("play a string")} inTuneText={tx("in tune")} />
        {/* which way to turn the peg: the app's words under the part */}
        <p className="turn" aria-hidden="true">
          {heard ? (inTune ? tx("in tune") : reading!.cents < 0 ? tx("tighten") : tx("loosen")) : "\u00a0"}
        </p>
      </div>

      <div className="strings" role="group" aria-label={tx("string")}>
        <Button
          data-pocket="tuner-string-auto"
          aria-pressed={string === null}
          onClick={() => {
            setString(null);
            send({ string: null });
          }}
        >
          auto
        </Button>
        {strings.map((n, i) => (
          <Button
            key={i}
            data-pocket="tuner-string"
            aria-pressed={string === i || (string === null && heard && reading!.string === i)}
            onClick={() => {
              setString(i);
              send({ string: i });
            }}
          >
            {name(n)}
          </Button>
        ))}
      </div>

      <div className="more">
        <NumberBox
          data-pocket="tuner-a4"
          className="a4"
          label="A4"
          unit="Hz"
          min={430}
          max={450}
          step={1}
          value={a4 ?? 440}
          onValueChange={(v: number | null) => {
            if (v == null) return;
            setA4(v);
            now.current = { ...now.current, a4: v };
          }}
          onValueCommit={() => send()}
        />
        <Button
          data-pocket="tuner-tone"
          aria-pressed={tone}
          onClick={() => {
            setTone(!tone);
            send({ tone: !tone });
          }}
        >
          {tx("reference tone")}
        </Button>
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
    </Card>
  );
}
