// A track's effects, or the master's: lofisounds' chain (a row each, in the
// order the sound goes through them) and, for the row picked, its device
// (an on key and its knobs). Adding, moving, bypassing and removing are each
// one step of undo; a knob is one step from the moment it is taken.
import { useState } from "react";
import { app, act, live } from "../lib/app";
import type { Effect, EffectId } from "../lib/api";
import { EFFECT_NAMES, effectState, fromKnob, toKnob, valueWords } from "../lib/effects";
import { lang, tx } from "../lib/i18n";
import { Chain } from "./lofisounds/react/Chain";
import { Device } from "./lofisounds/react/Device";
import Knob from "./kit/Knob";
import Setting from "./kit/Setting";
import Menu, { type MenuProps } from "./kit/Menu";
import { Button } from "./kit/Button";
import { Icon } from "./lofisounds/react/Icon";
import MixChain from "./MixChain";
import "./Effects.css";

export default function Effects({ track }: { track: number | null }) {
  const p = app.project;
  const specs = app.info?.catalog.effects ?? [];
  // the effects a person adds count to three; the mix chain *mix it* writes does not
  const max = app.info?.catalog.max_effects ?? 3;
  const [open, setOpen] = useState<number | null>(null);
  const [menu, setMenu] = useState<Omit<MenuProps, "onclose"> | null>(null);
  if (!p) return null;
  const list: Effect[] = (track === null ? p.master_effects : p.tracks[track]?.effects) ?? [];
  const name = (k: EffectId) => EFFECT_NAMES[k]?.[lang.code === "es" ? "es" : "en"] ?? k;
  const spec = (k: EffectId) => specs.find((s) => s.id === k);
  const state = (e: Effect) => {
    const s = spec(e.kind);
    if (!e.on) return tx("bypassed");
    return s ? effectState(s, e) : "";
  };
  const added = list.filter((x) => x.kind !== "mix_chain").length;
  const full = added >= max || list.length >= max + 1;
  const shown = open !== null && open < list.length ? open : null;
  const e = shown !== null ? list[shown] : null;
  const es = e ? spec(e.kind) : undefined;

  async function add(kind: EffectId) {
    await act({ type: "add_effect", track, kind });
    setOpen(list.length);
  }
  function turn(index: number, param: number, v: number) {
    list[index].values[param] = v;
    live({ type: "set_effect", track, index, param, value: v });
  }

  return (
    <section className="effects" data-s="Effects" data-pocket="fx" aria-label={track === null ? tx("master fx") : tx("fx")}>
      <Chain
        items={list.map((e) => ({ name: name(e.kind), on: e.on, state: state(e) }))}
        selected={shown}
        head={`${track === null ? tx("master fx") : tx("fx")} · ${added} / ${max} · ${track === null ? tx("before the lo-fi") : tx("before the fader")}`}
        words={{ on: tx("on"), remove: tx("remove"), move: tx("alt and an arrow move it") }}
        rootProps={{ "data-pocket": "fx-chain" }}
        rowProps={(i) => ({ row: { "data-pocket": "fx-row", "data-at": String(i) }, name: { "data-pocket": "fx-name" }, on: { "data-pocket": "fx-on" }, remove: { "data-pocket": "fx-remove" } })}
        onSelect={(i) => setOpen(shown === i ? null : i)}
        onToggle={(i, on) => void act({ type: "set_effect", track, index: i, on })}
        onMove={(from, to) => {
          void act({ type: "move_effect", track, from, to });
          if (shown === from) setOpen(to);
        }}
        onRemove={(i) => {
          void act({ type: "remove_effect", track, index: i });
          setOpen(null);
        }}
        tail={
          <Button
            variant="add"
            data-pocket="fx-add"
            disabled={full}
            aria-haspopup="menu"
            onClick={(ev) => {
              const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
              setMenu({ x: r.left, y: r.bottom, title: tx("add an effect"), name: "fx-add-menu", items: (["pitch_shift", "tape_echo", "lo_fi"] as EffectId[]).map((k) => ({ label: name(k), pick: () => void add(k) })) });
            }}
          >
            <Icon name="add" />
            {full ? `${added} / ${max}` : tx("add an effect")}
          </Button>
        }
      />
      {e && es && shown !== null && (
        <Device
          name={name(e.kind)}
          on={e.on}
          onOn={(on) => void act({ type: "set_effect", track, index: shown, on })}
          state={state(e)}
          words={{ on: tx("on"), bypassed: tx("bypassed") }}
          rootProps={{ "data-pocket": "fx-device", "data-kind": e.kind }}
          onKeyProps={{ "data-pocket": "fx-device-on" }}
          tail={
            <Button variant="ghost" size="icon" data-pocket="fx-device-close" aria-label={tx("close")} onClick={() => setOpen(null)}>
              <Icon name="close" />
            </Button>
          }
        >
          {e.kind === "mix_chain" ? (
            <MixChain track={track} index={shown} effect={e} spec={es} />
          ) : (
          es.params.map((param, pi) =>
            param.kind === "switch" ? (
              <Setting key={pi} name="fx-switch" on={(e.values[pi] ?? param.default) >= 0.5} onChange={(on) => void act({ type: "set_effect", track, index: shown, param: pi, value: on ? 1 : 0 })}>
                {tx(param.name)}
              </Setting>
            ) : (
              <Knob
                key={`${e.kind}-${pi}`}
                size={36}
                name="fx-knob"
                label={tx(param.name)}
                value={toKnob(param, e.values[pi] ?? param.default)}
                reset={toKnob(param, param.default)}
                bipolar={param.min < 0}
                range={param.kind === "amount" ? [0, 100] : [param.min, param.max]}
                step={param.kind === "choice" || param.kind === "whole" ? 1 : undefined}
                showValue
                format={(n) => valueWords(param, fromKnob(param, n))}
                onstart={() => void act({ type: "checkpoint", name: `${name(e.kind)} ${param.name}` })}
                onchange={(n) => turn(shown, pi, fromKnob(param, n))}
              />
            ),
          ))}
        </Device>
      )}
      {menu && <Menu {...menu} onclose={() => setMenu(null)} />}
    </section>
  );
}
