import { createServerFn } from "@tanstack/react-start";
import { memberMiddleware } from "@/serverFunctions/member";
import * as transcripts from "@/server/transcripts";

export const listTranscripts = createServerFn()
  .middleware([memberMiddleware])
  .handler(({ context }) => transcripts.listTranscripts(context.user.id));

export const getTranscript = createServerFn()
  .middleware([memberMiddleware])
  .validator((data: unknown) => transcripts.transcriptIdInput.parse(data))
  .handler(({ data, context }) => transcripts.getTranscript(context.user.id, data.id));

export const renameTranscript = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => transcripts.renameTranscriptInput.parse(data))
  .handler(({ data, context }) => transcripts.renameTranscript(context.user.id, data));

export const updateSegment = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => transcripts.updateSegmentInput.parse(data))
  .handler(({ data, context }) => transcripts.updateSegment(context.user.id, data));

export const deleteTranscript = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => transcripts.transcriptIdInput.parse(data))
  .handler(({ data, context }) => transcripts.deleteTranscript(context.user.id, data.id));
