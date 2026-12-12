import { describe, expect, it } from "vitest";
import { chunkText, decodePcm, encodeMp3, resample, timeStretch } from "@/server/audioCodec";

function tone(seconds: number, rate = 24000): Int16Array {
  const out = new Int16Array(Math.round(seconds * rate));
  for (let i = 0; i < out.length; i++) out[i] = Math.round(Math.sin((2 * Math.PI * 220 * i) / rate) * 8000);
  return out;
}

describe("chunkText", () => {
  it("keeps short text whole and splits long text at sentence breaks", () => {
    expect(chunkText("Hello there.")).toEqual(["Hello there."]);
    const long = Array.from({ length: 60 }, (_, i) => `Sentence number ${i} is here.`).join(" ");
    const chunks = chunkText(long, 300);
    expect(chunks.every((c) => c.length <= 300)).toBe(true);
    expect(chunks.every((c) => c.endsWith("."))).toBe(true);
    expect(chunks.join(" ")).toBe(long);
  });
});

describe("timeStretch", () => {
  it("changes length by the speed and leaves 1x alone", () => {
    const input = tone(2);
    expect(timeStretch(input, 1)).toBe(input);
    expect(Math.abs(timeStretch(input, 1.2).length - input.length / 1.2)).toBeLessThan(10);
    expect(Math.abs(timeStretch(input, 0.7).length - input.length / 0.7)).toBeLessThan(10);
  });
});

describe("decodePcm and resample", () => {
  it("reads a WAV header's rate and resamples to 24 kHz", () => {
    const samples = tone(0.5, 16000);
    const bytes = new Uint8Array(44 + samples.length * 2);
    const view = new DataView(bytes.buffer);
    bytes.set(new TextEncoder().encode("RIFF"), 0);
    bytes.set(new TextEncoder().encode("WAVEfmt "), 8);
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, 16000, true);
    bytes.set(new TextEncoder().encode("data"), 36);
    view.setUint32(40, samples.length * 2, true);
    samples.forEach((s, i) => view.setInt16(44 + i * 2, s, true));
    const decoded = decodePcm(bytes);
    expect(decoded.rate).toBe(16000);
    expect(decoded.samples.length).toBe(samples.length);
    expect(resample(decoded.samples, 16000).length).toBe(12000);
  });
});

describe("encodeMp3", () => {
  it("produces MPEG audio frames", () => {
    const mp3 = encodeMp3(tone(1));
    expect(mp3.length).toBeGreaterThan(1000);
    expect(mp3[0]).toBe(0xff);
  });
});
