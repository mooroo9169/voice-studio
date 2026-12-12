// The app's tools for AI clients, served by the Gateway at /mcp.
import { defineTools } from "@every-app/sdk/server";
import { z } from "zod";
import { ensureMember, getUsage } from "@/server/allowance";
import { listGenerations } from "@/server/speech";
import { getTranscript, listTranscripts } from "@/server/transcripts";
import { VOICES } from "@/server/voices";

export const tools = defineTools({
  list_voices: {
    description: "List the voices available for speech, with language, gender, style and use.",
    risk: "read",
    input: z.object({}).strict(),
    handler: () => VOICES.map(({ id, name, language, gender, style, useCase }) => ({ id, name, language, gender, style, useCase })),
  },
  get_usage: {
    description: "The user's characters used and left this month.",
    risk: "read",
    input: z.object({}).strict(),
    handler: async (_input, { user }) => {
      await ensureMember(user);
      return getUsage(user.id);
    },
  },
  search_generations: {
    description: "Search the user's past speech generations by text, newest first, ten per page.",
    risk: "read",
    input: z.object({ search: z.string().max(200).default(""), page: z.number().int().min(1).default(1) }).strict(),
    handler: (input, { user }) => listGenerations(user.id, { ...input, sort: "newest" }),
  },
  list_transcripts: {
    description: "List the user's transcripts with their status.",
    risk: "read",
    input: z.object({}).strict(),
    handler: (_input, { user }) => listTranscripts(user.id),
  },
  get_transcript: {
    description: "Read one of the user's transcripts with its timestamped segments.",
    risk: "read",
    input: z.object({ id: z.string().uuid() }).strict(),
    handler: async ({ id }, { user }) => (await getTranscript(user.id, id)) ?? { error: "No transcript with that id" },
  },
});
