// The mix chain's page: what *mix it* wrote on a track (or the master), to
// change by hand. Its curve (four bands to drag; a bell's Q by the wheel, a
// pinch or - and +), how much its compressor holds back now, and its knobs:
// trim, the cuts, de-ess, the compressor, drive, chorus, width. Every
// gesture is one step of undo.
import { act, app, live } from "../lib/app";
import type { Effect, EffectSpec } from "../lib/api";
import { MIX, bandValues, mixBands, mixKnob, mixWords } from "../lib/effects";
import { tx } from "../lib/i18n";
import Plot from "./kit/Plot";
import Reduction from "./kit/Reduction";
import Knob from "./kit/Knob";
import Setting from "./kit/Setting";

const KNOBS = [MIX.trim, MIX.lowCut, MIX.highCut, MIX.deess, MIX.threshold, MIX.ratio, MIX.attack, MIX.release, MIX.makeup, MIX.drive, MIX.chorus, MIX.width];
const BANDS = ["low", "low mid", "high mid", "high"];

export default function MixChain({ track, index, effect, spec }: { track: number | null; index: number; effect: Effect; spec: EffectSpec }) {
  const { bands, cuts } = mixBands(effect.values);
  const put = (param: number, value: number) => {
    effect.values[param] = value;
    live({ type: "set_effect", track, index, param, value });
  };
  const reduction = () => (track === null ? app.status?.master_reduction : app.status?.tracks[track]?.reduction) ?? 0;
  return (
    <>
      <div className="curve">
        <Plot
          name="mixchain-curve"
          label={tx("the mix chain's curve")}
          bands={bands}
          cuts={cuts}
          names={BANDS.map(tx)}
          onstart={() => void act({ type: "checkpoint", name: "mix chain curve" })}
          onchange={(next, d) => {
            for (const [param, value] of bandValues(d.index, next[d.index])) if (effect.values[param] !== value) put(param, value);
          }}
        />
        <Reduction name="mixchain-reduction" label={tx("reduction")} read={reduction} />
      </div>
      <Setting name="mixchain-bell" on={(effect.values[MIX.highShape] ?? 0) >= 0.5} onChange={(on) => void act({ type: "set_effect", track, index, param: MIX.highShape, value: on ? 1 : 0 })}>
        {tx("high band a bell")}
      </Setting>
      {KNOBS.map((pi) => {
        const param = spec.params[pi];
        if (!param) return null;
        const k = mixKnob(param, pi);
        const v = effect.values[pi] ?? param.default;
        return (
          <Knob
            key={pi}
            size={36}
            name="fx-knob"
            label={tx(param.name)}
            value={k.to(v)}
            reset={k.to(param.default)}
            bipolar={param.min < 0 && param.max > 0}
            range={[0, 100]}
            showValue
            format={(n) => mixWords(param, k.from(n))}
            onstart={() => void act({ type: "checkpoint", name: `mix chain ${param.name}` })}
            onchange={(n) => put(pi, k.from(n))}
          />
        );
      })}
    </>
  );
}
