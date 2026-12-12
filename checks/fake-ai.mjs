// A local stand-in for the Workers AI binding, used only by these checks.
// It answers the two kinds of model the app calls: speech synthesis (a short
// tone as 16-bit WAV, longer for longer text) and transcription (fixed
// timestamped segments). Text containing "[[model-down]]" makes synthesis fail.
const source = String.raw`
import { WorkerEntrypoint } from "cloudflare:workers";

function wav(samples, rate) {
  const data = samples.length * 2;
  const buf = new ArrayBuffer(44 + data);
  const v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); v.setUint32(4, 36 + data, true); w(8, "WAVE"); w(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true);
  v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, data, true);
  for (let i = 0; i < samples.length; i++) v.setInt16(44 + i * 2, samples[i], true);
  return new Uint8Array(buf);
}

export default class extends WorkerEntrypoint {
  async fetch() { return new Response("local model stand-in"); }
  async run(model, inputs) {
    if (model.includes("aura")) {
      const text = String(inputs.text ?? "");
      if (text.includes("[[model-down]]")) throw new Error("3040: model temporarily unavailable");
      const rate = Number(inputs.sample_rate ?? 24000);
      const n = Math.min(Math.round(rate * 0.02 * Math.max(text.length, 5)), rate * 20);
      const samples = new Int16Array(n);
      for (let i = 0; i < n; i++) samples[i] = Math.round(Math.sin(i / 8) * 6000);
      const bytes = wav(samples, rate);
      return new ReadableStream({ start(c) { c.enqueue(bytes); c.close(); } });
    }
    if (model.includes("whisper")) {
      const audio = inputs.audio;
      if (typeof audio !== "string" || audio.length === 0) throw new Error("no audio");
      return {
        text: "Welcome to the weekly product sync. Today we review the launch checklist. Marketing assets are ready for Friday.",
        transcription_info: { language: inputs.language || "en", duration: 9.4 },
        segments: [
          { start: 0, end: 3.2, text: " Welcome to the weekly product sync." },
          { start: 3.2, end: 6.1, text: " Today we review the launch checklist." },
          { start: 6.1, end: 9.4, text: " Marketing assets are ready for Friday." },
        ],
      };
    }
    throw new Error("unknown model " + model);
  }
}
`;

export const fakeAi = {
  bindings: { AI: { type: "worker", worker: "fake-workers-ai" } },
  workers: [
    {
      config: {
        name: "fake-workers-ai",
        compatibilityDate: "2025-06-01",
        manifest: { mainModule: "ai.mjs", modules: { "ai.mjs": { type: "esm", contents: source } } },
      },
    },
  ],
};

/** A small valid WAV file for uploads. */
export function sampleWav(seconds = 1) {
  const rate = 8000, n = rate * seconds, data = n * 2;
  const buf = Buffer.alloc(44 + data);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + data, 4); buf.write("WAVE", 8); buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34); buf.write("data", 36); buf.writeUInt32LE(data, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin(i / 5) * 4000), 44 + i * 2);
  return buf;
}
