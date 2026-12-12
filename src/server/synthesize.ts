import { env } from "cloudflare:workers";
import {
  SAMPLE_RATE,
  chunkText,
  concatSamples,
  decodePcm,
  encodeMp3,
  resample,
  timeStretch,
} from "@/server/audioCodec";
import type { Voice } from "@/server/voices";

/** The model's answer as bytes, whatever shape the binding returns. */
async function toBytes(output: unknown): Promise<Uint8Array> {
  if (output instanceof Uint8Array) return output;
  if (output instanceof ArrayBuffer) return new Uint8Array(output);
  if (output instanceof ReadableStream || output instanceof Response) {
    return new Uint8Array(await new Response(output as BodyInit).arrayBuffer());
  }
  const base64 =
    typeof output === "string"
      ? output
      : output && typeof output === "object" && "audio" in output
        ? String((output as { audio: unknown }).audio)
        : null;
  if (base64 === null) throw new Error("The speech model returned no audio");
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Speaks `text` with `voice` at `speed` and returns an MP3. Throws when the model fails. */
export async function synthesize(
  text: string,
  voice: Voice,
  speed = 1,
): Promise<Uint8Array> {
  const parts: Int16Array[] = [];
  const ai = env.AI as unknown as {
    run: (model: string, inputs: Record<string, unknown>) => Promise<unknown>;
  };
  for (const chunk of chunkText(text)) {
    const output = await ai.run(voice.model, {
      text: chunk,
      speaker: voice.speaker,
      encoding: "linear16",
      container: "wav",
      sample_rate: SAMPLE_RATE,
    });
    const { samples, rate } = decodePcm(await toBytes(output));
    parts.push(resample(samples, rate));
  }
  const pcm = concatSamples(parts);
  if (pcm.length === 0) throw new Error("The speech model returned no audio");
  return encodeMp3(timeStretch(pcm, speed));
}
