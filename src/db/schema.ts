import { sql } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";

const createdAt = () =>
  integer("created_at", { mode: "number" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`);

/** One row per member, keyed by the Gateway's user id, created on first sight. */
export const members = sqliteTable("members", {
  id: text("id").primaryKey(),
  email: text("email").notNull(),
  /** Characters per month for this member; null uses the workspace default. */
  allowanceOverride: integer("allowance_override"),
  createdAt: createdAt(),
});

export const appSettings = sqliteTable("app_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export const favorites = sqliteTable(
  "favorites",
  {
    userId: text("user_id").notNull(),
    voiceId: text("voice_id").notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.voiceId] })],
);

/** Characters a member used in a calendar month (UTC), as YYYY-MM. */
export const usage = sqliteTable(
  "usage",
  {
    userId: text("user_id").notNull(),
    month: text("month").notNull(),
    chars: integer("chars").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.month] })],
);

export const generations = sqliteTable(
  "generations",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    voiceId: text("voice_id").notNull(),
    text: text("text").notNull(),
    chars: integer("chars").notNull(),
    speed: real("speed").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("generations_user_created").on(t.userId, t.createdAt)],
);

export const transcripts = sqliteTable(
  "transcripts",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    title: text("title").notNull(),
    /** The language asked for, or null to detect it. */
    language: text("language"),
    detectedLanguage: text("detected_language"),
    fileName: text("file_name").notNull(),
    contentType: text("content_type").notNull(),
    size: integer("size").notNull(),
    durationSec: real("duration_sec"),
    status: text("status", { enum: ["processing", "done", "failed"] }).notNull(),
    error: text("error"),
    createdAt: createdAt(),
  },
  (t) => [index("transcripts_user_created").on(t.userId, t.createdAt)],
);

export const segments = sqliteTable(
  "segments",
  {
    id: text("id").primaryKey(),
    transcriptId: text("transcript_id").notNull(),
    userId: text("user_id").notNull(),
    position: integer("position").notNull(),
    start: real("start").notNull(),
    end: real("end").notNull(),
    speaker: text("speaker"),
    text: text("text").notNull(),
  },
  (t) => [index("segments_transcript").on(t.transcriptId, t.position)],
);

export const projects = sqliteTable(
  "projects",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    title: text("title").notNull(),
    defaultVoiceId: text("default_voice_id").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("projects_user").on(t.userId)],
);

export const paragraphs = sqliteTable(
  "paragraphs",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id").notNull(),
    userId: text("user_id").notNull(),
    position: integer("position").notNull(),
    text: text("text").notNull(),
    /** Null uses the project's default voice. */
    voiceId: text("voice_id"),
    /** The voice and text last rendered, or null if never rendered. */
    renderedVoiceId: text("rendered_voice_id"),
    renderedText: text("rendered_text"),
    createdAt: createdAt(),
  },
  (t) => [index("paragraphs_project").on(t.projectId, t.position)],
);
