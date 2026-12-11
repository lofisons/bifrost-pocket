import { test } from "node:test";
import assert from "node:assert/strict";
import { bind, boundTo, exportLayout, forget, importLayout, pickup, read } from "./learn.ts";

test("messages are read: a knob, a key and its release, a program", () => {
  assert.deepEqual(read([0xb3, 74, 127]), { from: { kind: "cc", ch: 3, num: 74 }, value: 1 });
  assert.deepEqual(read([0x99, 36, 64]).from, { kind: "note", ch: 9, num: 36 });
  assert.equal(read([0x90, 60, 0]).value, 0);
  assert.equal(read([0x80, 60, 40]).value, 0);
  assert.equal(read([0xc0, 5]).from.kind, "program");
  assert.equal(read([0xf8]), null);
});

test("one source moves one thing, one thing listens to one source", () => {
  const knob = { kind: "cc", ch: 0, num: 74 };
  let l = { controller: "MiniLab", bindings: [] };
  l = bind(l, knob, { part: "strip-pan", index: 2 });
  l = bind(l, knob, { part: "strip-pan", index: 3 });
  assert.equal(l.bindings.length, 1);
  assert.deepEqual(boundTo(l, knob), { part: "strip-pan", index: 3 });
  l = bind(l, { kind: "cc", ch: 0, num: 71 }, { part: "strip-pan", index: 3 });
  assert.equal(boundTo(l, knob), null, "the second knob took the pan over");
  l = forget(l, { part: "strip-pan", index: 3 });
  assert.equal(l.bindings.length, 0);
});

test("a learned knob does not jump: it takes over once it passes the value on screen", () => {
  let s = { caught: false, last: null, set: null };
  let r = pickup(s, 0.1, 0.6);
  assert.equal(r.move, false);
  r = pickup(r.state, 0.4, 0.6);
  assert.equal(r.move, false);
  r = pickup(r.state, 0.65, 0.6);
  assert.equal(r.move, true, "crossed");
  r = pickup(r.state, 0.7, 0.65);
  assert.equal(r.move, true, "follows once caught");
  // the screen moved it elsewhere (a mix, an undo): it has to be caught again
  r = pickup(r.state, 0.72, 0.2);
  assert.equal(r.move, false);
});

test("a layout goes out as a file and comes back; anything else is refused", () => {
  const l = bind({ controller: "Any keyboard", bindings: [] }, { kind: "note", ch: 9, num: 36 }, { part: "pad", index: 0 });
  assert.deepEqual(importLayout(exportLayout(l)), l);
  assert.throws(() => importLayout("{}"), /not a controller layout/);
  assert.throws(() => importLayout("nope"), /not a controller layout/);
  // written as this app's; a layout Mjolnir wrote still opens (ADR 0010)
  assert.equal(JSON.parse(exportLayout(l)).pocket, "controller");
  assert.equal(JSON.parse(exportLayout(l)).mjolnir, undefined);
  assert.deepEqual(importLayout(JSON.stringify({ mjolnir: "controller", ...l })), l);
});
