import { and, asc, desc, eq } from "drizzle-orm";
import { env } from "cloudflare:workers";
import { z } from "zod";
import { db } from "@/db";
import { segments, transcripts } from "@/db/schema";

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
export const ACCEPTED_EXTENSIONS = ["mp3", "wav", "m4a", "mp4", "mov", "webm"] as const;
const WHISPER = "@cf/openai/whisper-large-v3-turbo";

export const LANGUAGES: { code: string; name: string }[] = [
  { code: "en", name: "English" },
  { code: "es", name: "Spanish" },
  { code: "fr", name: "French" },
  { code: "de", name: "German" },
  { code: "it", name: "Italian" },
  { code: "pt", name: "Portuguese" },
  { code: "nl", name: "Dutch" },
  { code: "pl", name: "Polish" },
  { code: "ja", name: "Japanese" },
  { code: "zh", name: "Chinese" },
  { code: "ko", name: "Korean" },
  { code: "hi", name: "Hindi" },
  { code: "ar", name: "Arabic" },
  { code: "ru", name: "Russian" },
  { code: "tr", name: "Turkish" },
];

export function fileKey(userId: string, id: string): string {
  return `transcripts/${userId}/${id}`;
}

/** Why this file can't be transcribed, or null. */
export function validateUpload(file: { name: string; size: number; type: string }): string | null {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const typeOk = file.type === "" || /^(audio|video)\//.test(file.type);
  if (!(ACCEPTED_EXTENSIONS as readonly string[]).includes(extension) || !typeOk) {
    return "Upload an MP3, WAV, M4A, MP4, MOV or WEBM file.";
  }
  if (file.size === 0) return "The file is empty.";
  if (file.size > MAX_UPLOAD_BYTES) return "Files can be up to 25 MB.";
  return null;
}

export const uploadFields = z.object({
  title: z.string().trim().min(1, "Give the transcript a title").max(200),
  language: z
    .string()
    .optional()
    .transform((v) => (v ? v : null))
    .refine((v) => v === null || LANGUAGES.some((l) => l.code === v), "Unknown language"),
});

export interface TranscriptSummary {
  id: string;
  title: string;
  language: string | null;
  detectedLanguage: string | null;
  fileName: string;
  durationSec: number | null;
  status: "processing" | "done" | "failed";
  error: string | null;
  createdAt: number;
}

const summary = {
  id: transcripts.id,
  title: transcripts.title,
  language: transcripts.language,
  detectedLanguage: transcripts.detectedLanguage,
  fileName: transcripts.fileName,
  durationSec: transcripts.durationSec,
  status: transcripts.status,
  error: transcripts.error,
  createdAt: transcripts.createdAt,
};

/** Stores the file and the transcript row; transcription runs afterwards. */
export async function createTranscript(
  userId: string,
  fields: z.infer<typeof uploadFields>,
  file: File,
): Promise<string> {
  const id = crypto.randomUUID();
  await env.audio.put(fileKey(userId, id), file.stream(), {
    httpMetadata: { contentType: file.type || "application/octet-stream" },
  });
  await db.insert(transcripts).values({
    id,
    userId,
    title: fields.title,
    language: fields.language,
    fileName: file.name.slice(0, 200),
    contentType: file.type || "application/octet-stream",
    size: file.size,
    status: "processing",
  });
  return id;
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

interface WhisperOutput {
  text?: string;
  transcription_info?: { language?: string; duration?: number };
  segments?: { start?: number; end?: number; text?: string }[];
}

/** Runs the speech-to-text model on a stored file and saves the segments or the failure. */
export async function transcribe(userId: string, id: string): Promise<void> {
  try {
    const [row] = await db
      .select({ language: transcripts.language })
      .from(transcripts)
      .where(and(eq(transcripts.id, id), eq(transcripts.userId, userId)));
    if (!row) return;
    const object = await env.audio.get(fileKey(userId, id));
    if (!object) throw new Error("file missing");
    const bytes = new Uint8Array(await object.arrayBuffer());
    const ai = env.AI as unknown as {
      run: (model: string, inputs: Record<string, unknown>) => Promise<unknown>;
    };
    const output = (await ai.run(WHISPER, {
      audio: toBase64(bytes),
      ...(row.language ? { language: row.language } : {}),
    })) as WhisperOutput;
    const parts = (output.segments ?? [])
      .map((s) => ({ start: s.start ?? 0, end: s.end ?? s.start ?? 0, text: (s.text ?? "").trim() }))
      .filter((s) => s.text.length > 0);
    if (parts.length === 0 && output.text?.trim()) {
      const duration = output.transcription_info?.duration ?? 0;
      parts.push({ start: 0, end: duration, text: output.text.trim() });
    }
    await db.batch([
      db.delete(segments).where(and(eq(segments.transcriptId, id), eq(segments.userId, userId))),
      ...parts.map((part, position) =>
        db.insert(segments).values({ id: crypto.randomUUID(), transcriptId: id, userId, position, speaker: null, ...part }),
      ),
      db
        .update(transcripts)
        .set({
          status: "done",
          error: null,
          detectedLanguage: output.transcription_info?.language ?? row.language,
          durationSec: output.transcription_info?.duration ?? parts.at(-1)?.end ?? null,
        })
        .where(and(eq(transcripts.id, id), eq(transcripts.userId, userId))),
    ] as unknown as Parameters<typeof db.batch>[0]);
  } catch (error) {
    console.error("transcription failed", error);
    await db
      .update(transcripts)
      .set({ status: "failed", error: "The recording couldn't be transcribed." })
      .where(and(eq(transcripts.id, id), eq(transcripts.userId, userId)));
  }
}

export function listTranscripts(userId: string): Promise<TranscriptSummary[]> {
  return db
    .select(summary)
    .from(transcripts)
    .where(eq(transcripts.userId, userId))
    .orderBy(desc(transcripts.createdAt));
}

export interface Segment {
  id: string;
  start: number;
  end: number;
  speaker: string | null;
  text: string;
}

export async function getTranscript(
  userId: string,
  id: string,
): Promise<(TranscriptSummary & { segments: Segment[] }) | null> {
  const [row] = await db
    .select(summary)
    .from(transcripts)
    .where(and(eq(transcripts.id, id), eq(transcripts.userId, userId)));
  if (!row) return null;
  const list = await db
    .select({ id: segments.id, start: segments.start, end: segments.end, speaker: segments.speaker, text: segments.text })
    .from(segments)
    .where(and(eq(segments.transcriptId, id), eq(segments.userId, userId)))
    .orderBy(asc(segments.position));
  return { ...row, segments: list };
}

export const transcriptIdInput = z.object({ id: z.string().uuid() }).strict();
export const renameTranscriptInput = z
  .object({ id: z.string().uuid(), title: z.string().trim().min(1, "Give the transcript a title").max(200) })
  .strict();
export const updateSegmentInput = z
  .object({ id: z.string().uuid(), text: z.string().trim().min(1, "A segment can't be empty").max(5000) })
  .strict();

export async function renameTranscript(
  userId: string,
  { id, title }: z.infer<typeof renameTranscriptInput>,
): Promise<boolean> {
  const rows = await db
    .update(transcripts)
    .set({ title })
    .where(and(eq(transcripts.id, id), eq(transcripts.userId, userId)))
    .returning({ id: transcripts.id });
  return rows.length > 0;
}

export async function updateSegment(
  userId: string,
  { id, text }: z.infer<typeof updateSegmentInput>,
): Promise<boolean> {
  const rows = await db
    .update(segments)
    .set({ text })
    .where(and(eq(segments.id, id), eq(segments.userId, userId)))
    .returning({ id: segments.id });
  return rows.length > 0;
}

export async function deleteTranscript(userId: string, id: string): Promise<boolean> {
  const [rows] = await db.batch([
    db
      .delete(transcripts)
      .where(and(eq(transcripts.id, id), eq(transcripts.userId, userId)))
      .returning({ id: transcripts.id }),
    db.delete(segments).where(and(eq(segments.transcriptId, id), eq(segments.userId, userId))),
  ]);
  if (rows.length === 0) return false;
  await env.audio.delete(fileKey(userId, id));
  return true;
}
