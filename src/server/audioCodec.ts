import { Mp3Encoder } from "@breezystack/lamejs";

export const SAMPLE_RATE = 24_000;

/** Splits text into pieces of at most `max` characters, at sentence or word breaks. */
export function chunkText(text: string, max = 1800): string[] {
  const chunks: string[] = [];
  let rest = text.trim();
  while (rest.length > max) {
    const window = rest.slice(0, max);
    let cut = Math.max(
      window.lastIndexOf(". "),
      window.lastIndexOf("! "),
      window.lastIndexOf("? "),
      window.lastIndexOf("\n"),
    );
    if (cut < max / 2) cut = window.lastIndexOf(" ");
    if (cut <= 0) cut = max - 1;
    chunks.push(rest.slice(0, cut + 1).trim());
    rest = rest.slice(cut + 1).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

/** 16-bit mono samples from a WAV file, or from raw PCM at `fallbackRate`. */
export function decodePcm(
  bytes: Uint8Array,
  fallbackRate = SAMPLE_RATE,
): { samples: Int16Array; rate: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (offset: number) =>
    String.fromCharCode(...bytes.subarray(offset, offset + 4));
  if (bytes.length >= 12 && tag(0) === "RIFF" && tag(8) === "WAVE") {
    let offset = 12;
    let rate = fallbackRate;
    let channels = 1;
    while (offset + 8 <= bytes.length) {
      const id = tag(offset);
      let size = view.getUint32(offset + 4, true);
      const body = offset + 8;
      if (id === "fmt ") {
        channels = view.getUint16(body + 2, true);
        rate = view.getUint32(body + 4, true);
      } else if (id === "data") {
        // Streamed WAVs may carry a placeholder size.
        if (size === 0 || body + size > bytes.length) size = bytes.length - body;
        const frames = Math.floor(size / 2 / channels);
        const samples = new Int16Array(frames);
        for (let i = 0; i < frames; i++) {
          samples[i] = view.getInt16(body + i * 2 * channels, true);
        }
        return { samples, rate };
      }
      offset = body + size + (size % 2);
    }
    return { samples: new Int16Array(0), rate };
  }
  const frames = Math.floor(bytes.length / 2);
  const samples = new Int16Array(frames);
  for (let i = 0; i < frames; i++) samples[i] = view.getInt16(i * 2, true);
  return { samples, rate: fallbackRate };
}

/**
 * Changes tempo without changing pitch (WSOLA): `speed` 1.2 is 20% faster.
 * Overlapping windows are taken from the input at the new pace and aligned
 * on the waveform before they are added together.
 */
export function timeStretch(
  input: Int16Array,
  speed: number,
  rate = SAMPLE_RATE,
): Int16Array {
  if (Math.abs(speed - 1) < 0.001 || input.length === 0) return input;
  const frame = Math.round(rate * 0.04);
  const hop = frame >> 1;
  const tolerance = Math.round(rate * 0.006);
  const window = new Float32Array(frame);
  for (let i = 0; i < frame; i++) {
    window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / frame);
  }
  const outLength = Math.ceil(input.length / speed) + frame;
  const out = new Float32Array(outLength);
  const at = (i: number) => (i >= 0 && i < input.length ? input[i]! : 0);
  let previous = 0;
  for (let k = 0, outPos = 0; outPos < outLength - frame; k++, outPos += hop) {
    const ideal = Math.round(k * hop * speed);
    let best = ideal;
    if (k > 0) {
      // The natural continuation of the last frame is what to match.
      const target = previous + hop;
      let bestScore = -Infinity;
      for (let d = -tolerance; d <= tolerance; d += 2) {
        const candidate = ideal + d;
        let score = 0;
        for (let i = 0; i < frame; i += 4) score += at(target + i) * at(candidate + i);
        if (score > bestScore) {
          bestScore = score;
          best = candidate;
        }
      }
    }
    if (best >= input.length) break;
    for (let i = 0; i < frame; i++) out[outPos + i]! += at(best + i) * window[i]!;
    previous = best;
  }
  const length = Math.min(outLength, Math.round(input.length / speed));
  const result = new Int16Array(length);
  for (let i = 0; i < length; i++) {
    result[i] = Math.max(-32768, Math.min(32767, Math.round(out[i]!)));
  }
  return result;
}

/** Linear resampling to the app's one sample rate, so every MP3 matches. */
export function resample(input: Int16Array, from: number, to = SAMPLE_RATE): Int16Array {
  if (from === to || input.length === 0) return input;
  const length = Math.round((input.length * to) / from);
  const out = new Int16Array(length);
  for (let i = 0; i < length; i++) {
    const pos = (i * from) / to;
    const j = Math.floor(pos);
    const frac = pos - j;
    const a = input[j] ?? 0;
    const b = input[j + 1] ?? a;
    out[i] = Math.round(a + (b - a) * frac);
  }
  return out;
}

/** Mono MP3 at 48 kbps. Files from this encoder can be joined end to end. */
export function encodeMp3(samples: Int16Array, rate = SAMPLE_RATE): Uint8Array {
  const encoder = new Mp3Encoder(1, rate, 48);
  const parts: Uint8Array[] = [];
  for (let i = 0; i < samples.length; i += 1152) {
    const part = encoder.encodeBuffer(samples.subarray(i, i + 1152));
    if (part.length) parts.push(part);
  }
  const tail = encoder.flush();
  if (tail.length) parts.push(tail);
  return concatBytes(parts);
}

export function concatBytes(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export function concatSamples(parts: Int16Array[]): Int16Array {
  const out = new Int16Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}
