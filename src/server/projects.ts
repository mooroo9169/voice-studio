import { and, asc, count, desc, eq } from "drizzle-orm";
import { env } from "cloudflare:workers";
import { z } from "zod";
import { db } from "@/db";
import { paragraphs, projects } from "@/db/schema";
import { addUsage, checkAllowance } from "@/server/allowance";
import { concatBytes } from "@/server/audioCodec";
import { synthesize } from "@/server/synthesize";
import { findVoice, voiceIdSchema } from "@/server/voices";

export const MAX_PROJECTS = 20;
export const MAX_PARAGRAPH_CHARS = 5000;

export function paragraphKey(userId: string, projectId: string, paragraphId: string): string {
  return `projects/${userId}/${projectId}/${paragraphId}.mp3`;
}

export interface ProjectSummary {
  id: string;
  title: string;
  defaultVoiceId: string;
  createdAt: number;
  paragraphs: number;
}

export interface Paragraph {
  id: string;
  text: string;
  voiceId: string | null;
  rendered: boolean;
}

export interface ProjectDetail {
  id: string;
  title: string;
  defaultVoiceId: string;
  paragraphs: Paragraph[];
}

const title = z.string().trim().min(1, "Give the project a title").max(200);
const paragraphText = z
  .string()
  .trim()
  .min(1, "A paragraph can't be empty")
  .max(MAX_PARAGRAPH_CHARS, `A paragraph can be up to ${MAX_PARAGRAPH_CHARS.toLocaleString("en-US")} characters`);
const id = z.string().uuid();

export const createProjectInput = z.object({ title, defaultVoiceId: voiceIdSchema }).strict();
export const updateProjectInput = z
  .object({ id, title: title.optional(), defaultVoiceId: voiceIdSchema.optional() })
  .strict();
export const projectIdInput = z.object({ id }).strict();
export const addParagraphInput = z.object({ projectId: id, text: paragraphText }).strict();
export const updateParagraphInput = z
  .object({ id, text: paragraphText.optional(), voiceId: voiceIdSchema.nullable().optional() })
  .strict();
export const moveParagraphInput = z.object({ id, direction: z.enum(["up", "down"]) }).strict();
export const paragraphIdInput = z.object({ id }).strict();

async function ownedProject(userId: string, projectId: string) {
  const [row] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, userId)));
  return row ?? null;
}

export async function listProjects(userId: string): Promise<ProjectSummary[]> {
  const rows = await db
    .select({
      id: projects.id,
      title: projects.title,
      defaultVoiceId: projects.defaultVoiceId,
      createdAt: projects.createdAt,
      paragraphs: count(paragraphs.id),
    })
    .from(projects)
    .leftJoin(paragraphs, eq(paragraphs.projectId, projects.id))
    .where(eq(projects.userId, userId))
    .groupBy(projects.id)
    .orderBy(desc(projects.createdAt));
  return rows.map((row) => ({ ...row, paragraphs: Number(row.paragraphs) }));
}

export type Created = { ok: true; id: string } | { ok: false; error: string };

export async function createProject(
  userId: string,
  input: z.infer<typeof createProjectInput>,
): Promise<Created> {
  const [{ total }] = (await db
    .select({ total: count() })
    .from(projects)
    .where(eq(projects.userId, userId))) as [{ total: number }];
  if (Number(total) >= MAX_PROJECTS) {
    return { ok: false, error: `You can have up to ${MAX_PROJECTS} projects. Delete one to start another.` };
  }
  const projectId = crypto.randomUUID();
  await db.insert(projects).values({ id: projectId, userId, ...input });
  return { ok: true, id: projectId };
}

function effectiveVoice(paragraph: { voiceId: string | null }, defaultVoiceId: string): string {
  return paragraph.voiceId ?? defaultVoiceId;
}

function isRendered(
  p: { text: string; voiceId: string | null; renderedText: string | null; renderedVoiceId: string | null },
  defaultVoiceId: string,
): boolean {
  return p.renderedText === p.text && p.renderedVoiceId === effectiveVoice(p, defaultVoiceId);
}

async function projectParagraphs(userId: string, projectId: string) {
  return db
    .select()
    .from(paragraphs)
    .where(and(eq(paragraphs.projectId, projectId), eq(paragraphs.userId, userId)))
    .orderBy(asc(paragraphs.position), asc(paragraphs.createdAt));
}

export async function getProject(userId: string, projectId: string): Promise<ProjectDetail | null> {
  const project = await ownedProject(userId, projectId);
  if (!project) return null;
  const rows = await projectParagraphs(userId, projectId);
  return {
    id: project.id,
    title: project.title,
    defaultVoiceId: project.defaultVoiceId,
    paragraphs: rows.map((p) => ({
      id: p.id,
      text: p.text,
      voiceId: p.voiceId,
      rendered: isRendered(p, project.defaultVoiceId),
    })),
  };
}

export async function updateProject(
  userId: string,
  { id: projectId, ...change }: z.infer<typeof updateProjectInput>,
): Promise<boolean> {
  if (change.title === undefined && change.defaultVoiceId === undefined) return false;
  const rows = await db
    .update(projects)
    .set(change)
    .where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
    .returning({ id: projects.id });
  return rows.length > 0;
}

export async function deleteProject(userId: string, projectId: string): Promise<boolean> {
  const project = await ownedProject(userId, projectId);
  if (!project) return false;
  const rows = await projectParagraphs(userId, projectId);
  await db.batch([
    db.delete(paragraphs).where(and(eq(paragraphs.projectId, projectId), eq(paragraphs.userId, userId))),
    db.delete(projects).where(and(eq(projects.id, projectId), eq(projects.userId, userId))),
  ]);
  if (rows.length) await env.audio.delete(rows.map((p) => paragraphKey(userId, projectId, p.id)));
  return true;
}

export async function addParagraph(
  userId: string,
  { projectId, text }: z.infer<typeof addParagraphInput>,
): Promise<boolean> {
  const project = await ownedProject(userId, projectId);
  if (!project) return false;
  const rows = await projectParagraphs(userId, projectId);
  const position = (rows.at(-1)?.position ?? -1) + 1;
  await db.insert(paragraphs).values({ id: crypto.randomUUID(), projectId, userId, position, text });
  return true;
}

async function ownedParagraph(userId: string, paragraphId: string) {
  const [row] = await db
    .select()
    .from(paragraphs)
    .where(and(eq(paragraphs.id, paragraphId), eq(paragraphs.userId, userId)));
  return row ?? null;
}

export async function updateParagraph(
  userId: string,
  { id: paragraphId, ...change }: z.infer<typeof updateParagraphInput>,
): Promise<boolean> {
  if (change.text === undefined && change.voiceId === undefined) return false;
  const rows = await db
    .update(paragraphs)
    .set(change)
    .where(and(eq(paragraphs.id, paragraphId), eq(paragraphs.userId, userId)))
    .returning({ id: paragraphs.id });
  return rows.length > 0;
}

export async function moveParagraph(
  userId: string,
  { id: paragraphId, direction }: z.infer<typeof moveParagraphInput>,
): Promise<boolean> {
  const paragraph = await ownedParagraph(userId, paragraphId);
  if (!paragraph) return false;
  const rows = await projectParagraphs(userId, paragraph.projectId);
  const index = rows.findIndex((p) => p.id === paragraphId);
  const swap = rows[direction === "up" ? index - 1 : index + 1];
  if (!swap) return true;
  // Renumber the whole list so ties from older positions can't stick.
  const order = rows.map((p) => p.id);
  order[index] = swap.id;
  order[rows.indexOf(swap)] = paragraphId;
  await db.batch(
    order.map((pid, position) =>
      db.update(paragraphs).set({ position }).where(and(eq(paragraphs.id, pid), eq(paragraphs.userId, userId))),
    ) as unknown as Parameters<typeof db.batch>[0],
  );
  return true;
}

export async function deleteParagraph(userId: string, paragraphId: string): Promise<boolean> {
  const paragraph = await ownedParagraph(userId, paragraphId);
  if (!paragraph) return false;
  await db.delete(paragraphs).where(and(eq(paragraphs.id, paragraphId), eq(paragraphs.userId, userId)));
  await env.audio.delete(paragraphKey(userId, paragraph.projectId, paragraphId));
  return true;
}

export type GenerateResult =
  | { ok: true; rendered: number; chars: number }
  | { ok: false; error: string; rendered: number };

/** Renders every paragraph that is new or changed since its last render. */
export async function generateProject(userId: string, projectId: string): Promise<GenerateResult> {
  const project = await ownedProject(userId, projectId);
  if (!project) return { ok: false, error: "Project not found.", rendered: 0 };
  const rows = await projectParagraphs(userId, projectId);
  const pending = rows.filter((p) => !isRendered(p, project.defaultVoiceId));
  if (pending.length === 0) return { ok: true, rendered: 0, chars: 0 };
  const chars = pending.reduce((sum, p) => sum + p.text.length, 0);
  const refused = await checkAllowance(userId, chars);
  if (refused) return { ok: false, error: refused, rendered: 0 };
  let rendered = 0;
  for (const p of pending) {
    const voiceId = effectiveVoice(p, project.defaultVoiceId);
    const voice = findVoice(voiceId) ?? findVoice(project.defaultVoiceId)!;
    let mp3: Uint8Array;
    try {
      mp3 = await synthesize(p.text, voice);
    } catch (error) {
      console.error("paragraph render failed", error);
      return { ok: false, error: "Some paragraphs couldn't be rendered. Generate again to retry.", rendered };
    }
    await env.audio.put(paragraphKey(userId, projectId, p.id), mp3, { httpMetadata: { contentType: "audio/mpeg" } });
    await db.batch([
      db
        .update(paragraphs)
        .set({ renderedText: p.text, renderedVoiceId: voiceId })
        .where(and(eq(paragraphs.id, p.id), eq(paragraphs.userId, userId))),
      addUsage(userId, p.text.length),
    ]);
    rendered++;
  }
  return { ok: true, rendered, chars };
}

export type ProjectAudio =
  | { status: "ok"; title: string; body: Uint8Array }
  | { status: "missing" }
  | { status: "incomplete" };

/** The whole project as one MP3, paragraphs in order; every paragraph must be rendered. */
export async function projectAudio(userId: string, projectId: string): Promise<ProjectAudio> {
  const project = await getProject(userId, projectId);
  if (!project) return { status: "missing" };
  if (project.paragraphs.length === 0 || project.paragraphs.some((p) => !p.rendered)) {
    return { status: "incomplete" };
  }
  const parts: Uint8Array[] = [];
  for (const p of project.paragraphs) {
    const object = await env.audio.get(paragraphKey(userId, projectId, p.id));
    if (!object) return { status: "incomplete" };
    parts.push(new Uint8Array(await object.arrayBuffer()));
  }
  return { status: "ok", title: project.title, body: concatBytes(parts) };
}

