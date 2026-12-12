import { and, asc, desc, eq, sql } from "drizzle-orm";
import { env } from "cloudflare:workers";
import { z } from "zod";
import { db } from "@/db";
import { generations } from "@/db/schema";
import { addUsage, checkAllowance } from "@/server/allowance";
import { synthesize } from "@/server/synthesize";
import { findVoice, voiceIdSchema } from "@/server/voices";

export const MAX_CHARS = 5000;
export const SPEEDS = [0.7, 0.8, 0.9, 1, 1.1, 1.2] as const;

export const createSpeechInput = z
  .object({
    text: z.string().max(20_000),
    voiceId: voiceIdSchema,
    speed: z.number().refine((s) => SPEEDS.some((v) => Math.abs(v - s) < 0.001), "Pick a listed speed"),
  })
  .strict();

export function generationKey(userId: string, id: string): string {
  return `gen/${userId}/${id}.mp3`;
}

export interface Generation {
  id: string;
  voiceId: string;
  text: string;
  chars: number;
  speed: number;
  createdAt: number;
}

const shown = {
  id: generations.id,
  voiceId: generations.voiceId,
  text: generations.text,
  chars: generations.chars,
  speed: generations.speed,
  createdAt: generations.createdAt,
};

/** Why `text` can't be spoken, or null. */
export function validateText(text: string): string | null {
  if (text.trim().length === 0) return "Enter some text first.";
  if (text.length > MAX_CHARS) {
    return `Text is ${text.length.toLocaleString("en-US")} characters; the limit is ${MAX_CHARS.toLocaleString("en-US")}.`;
  }
  return null;
}

export type SpeechResult =
  | { ok: true; generation: Generation }
  | { ok: false; error: string };

/**
 * Checks the text and allowance, then calls the model. Only a finished
 * generation is saved and counted, in one batch with its usage.
 */
export async function createSpeech(
  userId: string,
  input: z.infer<typeof createSpeechInput>,
): Promise<SpeechResult> {
  const invalid = validateText(input.text);
  if (invalid) return { ok: false, error: invalid };
  const chars = input.text.length;
  const refused = await checkAllowance(userId, chars);
  if (refused) return { ok: false, error: refused };
  const voice = findVoice(input.voiceId)!;
  let mp3: Uint8Array;
  try {
    mp3 = await synthesize(input.text, voice, input.speed);
  } catch (error) {
    console.error("speech generation failed", error);
    return { ok: false, error: "We couldn't generate speech. Try again in a moment." };
  }
  const id = crypto.randomUUID();
  await env.audio.put(generationKey(userId, id), mp3, {
    httpMetadata: { contentType: "audio/mpeg" },
  });
  const createdAt = Date.now();
  const generation: Generation = { id, voiceId: voice.id, text: input.text, chars, speed: input.speed, createdAt };
  await db.batch([
    db.insert(generations).values({ ...generation, userId }),
    addUsage(userId, chars),
  ]);
  return { ok: true, generation };
}

export const listGenerationsInput = z
  .object({
    search: z.string().max(200).default(""),
    sort: z.enum(["newest", "oldest", "most", "fewest"]).default("newest"),
    page: z.number().int().min(1).default(1),
  })
  .strict();

export const PAGE_SIZE = 10;

export async function listGenerations(
  userId: string,
  { search, sort, page }: z.infer<typeof listGenerationsInput>,
): Promise<{ items: Generation[]; total: number; page: number }> {
  const term = search.trim().replace(/[\\%_]/g, (c) => `\\${c}`);
  const where = term
    ? and(eq(generations.userId, userId), sql`${generations.text} like ${`%${term}%`} escape '\\'`)
    : eq(generations.userId, userId);
  const order = {
    newest: [desc(generations.createdAt), desc(generations.id)],
    oldest: [asc(generations.createdAt), asc(generations.id)],
    most: [desc(generations.chars), desc(generations.createdAt)],
    fewest: [asc(generations.chars), desc(generations.createdAt)],
  }[sort];
  const [{ total }] = (await db
    .select({ total: sql<number>`count(*)` })
    .from(generations)
    .where(where)) as [{ total: number }];
  const items = await db
    .select(shown)
    .from(generations)
    .where(where)
    .orderBy(...order)
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);
  return { items, total: Number(total), page };
}

export async function getGeneration(userId: string, id: string): Promise<Generation | null> {
  const [row] = await db
    .select(shown)
    .from(generations)
    .where(and(eq(generations.id, id), eq(generations.userId, userId)));
  return row ?? null;
}

export const generationIdInput = z.object({ id: z.string().uuid() }).strict();

/** Deletes the member's generation and its audio; false when it isn't theirs. */
export async function deleteGeneration(userId: string, id: string): Promise<boolean> {
  const [row] = await db
    .delete(generations)
    .where(and(eq(generations.id, id), eq(generations.userId, userId)))
    .returning({ id: generations.id });
  if (!row) return false;
  await env.audio.delete(generationKey(userId, id));
  return true;
}
