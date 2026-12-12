import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { favorites } from "@/db/schema";

export const USE_CASES = [
  "narration",
  "conversational",
  "characters",
  "social",
  "advertising",
] as const;
export type UseCase = (typeof USE_CASES)[number];

export interface Voice {
  id: string;
  name: string;
  language: "English" | "Spanish";
  gender: "Female" | "Male";
  style: string;
  useCase: UseCase;
  model: "@cf/deepgram/aura-2-en" | "@cf/deepgram/aura-2-es";
  speaker: string;
}

const en = (speaker: string, gender: Voice["gender"], style: string, useCase: UseCase): Voice => ({
  id: `en-${speaker}`,
  name: speaker.charAt(0).toUpperCase() + speaker.slice(1),
  language: "English",
  gender,
  style,
  useCase,
  model: "@cf/deepgram/aura-2-en",
  speaker,
});
const es = (speaker: string, gender: Voice["gender"], style: string, useCase: UseCase): Voice => ({
  ...en(speaker, gender, style, useCase),
  id: `es-${speaker}`,
  language: "Spanish",
  model: "@cf/deepgram/aura-2-es",
});

/** The fixed catalogue: each voice is one speaker of a Workers AI speech model. */
export const VOICES: Voice[] = [
  en("asteria", "Female", "Warm and clear", "narration"),
  en("athena", "Female", "Calm and measured", "narration"),
  en("helena", "Female", "Gentle", "narration"),
  en("odysseus", "Male", "Steady", "narration"),
  en("luna", "Female", "Friendly", "conversational"),
  en("orion", "Male", "Approachable", "conversational"),
  en("arcas", "Male", "Relaxed", "conversational"),
  en("zeus", "Male", "Deep and commanding", "characters"),
  en("pandora", "Female", "Playful", "characters"),
  en("draco", "Male", "Dramatic", "characters"),
  en("thalia", "Female", "Upbeat", "social"),
  en("hermes", "Male", "Energetic", "social"),
  en("iris", "Female", "Bright", "social"),
  en("hera", "Female", "Polished", "advertising"),
  en("apollo", "Male", "Confident", "advertising"),
  en("mars", "Male", "Smooth", "advertising"),
  es("carina", "Female", "Warm", "narration"),
  es("javier", "Male", "Steady", "narration"),
  es("celeste", "Female", "Friendly", "conversational"),
  es("alvaro", "Male", "Relaxed", "conversational"),
  es("nestor", "Male", "Expressive", "characters"),
  es("selena", "Female", "Lively", "social"),
  es("diana", "Female", "Polished", "advertising"),
];

export const DEFAULT_VOICE_ID = "en-asteria";

export function findVoice(id: string | null | undefined): Voice | undefined {
  return VOICES.find((voice) => voice.id === id);
}

export const voiceIdSchema = z
  .string()
  .refine((id) => findVoice(id) !== undefined, "Pick a voice from the list");

export const toggleFavoriteInput = z
  .object({ voiceId: voiceIdSchema, favorite: z.boolean() })
  .strict();

export async function listFavoriteIds(userId: string): Promise<string[]> {
  const rows = await db
    .select({ voiceId: favorites.voiceId })
    .from(favorites)
    .where(eq(favorites.userId, userId))
    .orderBy(favorites.createdAt);
  return rows.map((row) => row.voiceId);
}

export async function setFavorite(
  userId: string,
  { voiceId, favorite }: z.infer<typeof toggleFavoriteInput>,
): Promise<void> {
  if (favorite) {
    await db.insert(favorites).values({ userId, voiceId }).onConflictDoNothing();
  } else {
    await db
      .delete(favorites)
      .where(and(eq(favorites.userId, userId), eq(favorites.voiceId, voiceId)));
  }
}
