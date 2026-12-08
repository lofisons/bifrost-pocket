// Offline bounce, off the audio thread: its own copy of the engine renders a
// project file (its bytes) to WAV or MIDI bytes, or mixes it (mix it), a step at a time,
// saying how far it is. For the export sheet (`exporting`) each file is bounced a
// second of the song at a time, said as it goes: the sheet can stop it by ending
// the worker. A WAV that would clip comes lowered, saying by how many dB; the
// song's mix also gives the project's preview.
self.onmessage = (e) => {
  const { wasm, file, sampleRate, what, mix, exporting } = e.data;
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
  if (exporting) {
    const { items, bits } = exporting;
    const out = [];
    const lowered = [];
    let preview = null;
    const copy = (n) => (n ? new Uint8Array(x.memory.buffer, x.mj_result_ptr(), n).slice() : null);
    items.forEach((w, i) => {
      if (w < 0) {
        out.push(copy(x.mj_render(p, file.length, sampleRate, w)));
        lowered.push(0);
        return self.postMessage({ progress: (i + 1) / items.length });
      }
      if (!x.mj_export_begin(p, file.length, sampleRate, w)) {
        out.push(null);
        lowered.push(0);
        return;
      }
      let done = 0;
      while (done < 1000) {
        done = x.mj_export_step(1, sampleRate);
        self.postMessage({ progress: (i + done / 1000) / items.length });
      }
      out.push(copy(x.mj_export_result(sampleRate, bits, w === 0 ? 1 : 0)));
      lowered.push(x.mj_export_lowered());
      if (w === 0) preview = copy(x.mj_export_preview(sampleRate));
    });
    return self.postMessage({ out, lowered, preview });
  }
  const out = what.map((w) => {
    const n = x.mj_render(p, file.length, sampleRate, w);
    return n ? new Uint8Array(x.memory.buffer, x.mj_result_ptr(), n).slice() : null;
  });
  self.postMessage({ out });
};
