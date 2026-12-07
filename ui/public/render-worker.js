// Offline bounce, off the audio thread: its own copy of the engine renders a
// project file (its bytes) to WAV or MIDI bytes, or mixes it (mix it), a step at a time,
// saying how far it is.
self.onmessage = (e) => {
  const { wasm, file, sampleRate, what, mix } = e.data;
  const x = new WebAssembly.Instance(new WebAssembly.Module(wasm), {}).exports;
  x.mj_init(sampleRate);
  const p = x.mj_alloc(file.length);
  new Uint8Array(x.memory.buffer, p, file.length).set(file);
  const text = (n) => new TextDecoder().decode(new Uint8Array(x.memory.buffer, x.mj_result_ptr(), n).slice());
  if (mix) {
    const started = x.mj_mix_begin(p, file.length, sampleRate);
    if (started < 0) return self.postMessage({ error: text(-started) });
    let done = 0;
    while (done < 1000) {
      done = x.mj_mix_step(2);
      self.postMessage({ progress: done / 1000 });
    }
    return self.postMessage({ plan: text(x.mj_mix_result()) });
  }
  const out = what.map((w) => {
    const n = x.mj_render(p, file.length, sampleRate, w);
    return n ? new Uint8Array(x.memory.buffer, x.mj_result_ptr(), n).slice() : null;
  });
  self.postMessage({ out });
};
