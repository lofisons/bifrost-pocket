import { test } from "node:test";
import assert from "node:assert/strict";
import { effectState, fromKnob, toKnob, valueWords } from "./effects.ts";

const amount = (name, d = 0) => ({ name, min: 0, max: 1, default: d, kind: "amount", unit: "", choices: [] });
const PITCH = {
  id: "pitch_shift",
  latency: true,
  params: [
    { name: "pitch", min: -24, max: 24, default: 0, kind: "whole", unit: "st", choices: [] },
    { name: "fine", min: -100, max: 100, default: 0, kind: "plain", unit: "ct", choices: [] },
    { name: "mode", min: 0, max: 1, default: 0, kind: "choice", unit: "", choices: ["fast", "smooth"] },
    amount("mix", 1),
  ],
};
const ECHO = {
  id: "tape_echo",
  latency: false,
  params: [
    { name: "time", min: 30, max: 2000, default: 380, kind: "plain", unit: "ms", choices: [] },
    { name: "sync", min: 0, max: 7, default: 0, kind: "choice", unit: "", choices: ["free", "1/2", "1/4.", "1/4", "1/8.", "1/8", "1/8t", "1/16"] },
    amount("feedback", 0.45),
    { name: "ping pong", min: 0, max: 1, default: 0, kind: "switch", unit: "", choices: [] },
  ],
};
const LOFI = { id: "lo_fi", latency: false, params: ["tape", "warmth", "vinyl", "crush", "age", "width"].map((n) => amount(n)) };

test("a value goes to its knob and back; a choice and a whole land on whole numbers", () => {
  const pitch = PITCH.params[0];
  assert.equal(toKnob(pitch, 0), 0.5);
  assert.equal(fromKnob(pitch, 0.5), 0);
  assert.equal(fromKnob(pitch, 0.66), 8);
  assert.equal(fromKnob(PITCH.params[2], 0.7), 1);
  assert.equal(toKnob(pitch, 99), 1, "never past the end");
});

test("a value in words", () => {
  assert.equal(valueWords(PITCH.params[0], 7), "+7 st");
  assert.equal(valueWords(PITCH.params[0], -12), "-12 st");
  assert.equal(valueWords(PITCH.params[1], 0), "0 ct");
  assert.equal(valueWords(ECHO.params[0], 380.4), "380 ms");
  assert.equal(valueWords(ECHO.params[1], 4), "1/8.");
  assert.equal(valueWords(ECHO.params[2], 0.45), "45 %");
  assert.equal(valueWords(ECHO.params[3], 1), "on");
});

test("an effect's state in a few words", () => {
  assert.equal(effectState(PITCH, { kind: "pitch_shift", on: true, values: [7, 0, 1, 1] }), "+7 st · smooth");
  assert.equal(effectState(PITCH, { kind: "pitch_shift", on: true, values: [-5, 20, 0, 1] }), "-5 st · +20 ct · fast");
  assert.equal(effectState(ECHO, { kind: "tape_echo", on: true, values: [380, 4, 0.45, 1] }), "1/8. · ping pong");
  assert.equal(effectState(ECHO, { kind: "tape_echo", on: true, values: [250, 0, 0.45, 0] }), "250 ms");
  assert.equal(effectState(LOFI, { kind: "lo_fi", on: true, values: [0.2, 0, 0.6, 0, 0, 0.5] }), "vinyl · tape");
  assert.equal(effectState(LOFI, { kind: "lo_fi", on: true, values: [0, 0, 0, 0, 0, 0.5] }), "clean");
});
