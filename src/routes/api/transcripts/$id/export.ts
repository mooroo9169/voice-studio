import { createFileRoute } from "@tanstack/react-router";
import { toPlainText, toSrt } from "@/server/captions";
import { memberFor, notFound, slug } from "@/server/http";
import { getTranscript } from "@/server/transcripts";

// A transcript as plain text or SRT captions, for its owner only.
export const Route = createFileRoute("/api/transcripts/$id/export")({
  server: {
    handlers: {
      GET: async ({ request, params }: { request: Request; params: { id: string } }) => {
        const user = await memberFor(request);
        if (user instanceof Response) return user;
        const transcript = /^[0-9a-f-]{36}$/.test(params.id) ? await getTranscript(user.id, params.id) : null;
        if (!transcript) return notFound();
        const format = new URL(request.url).searchParams.get("format") === "srt" ? "srt" : "txt";
        const body = format === "srt" ? toSrt(transcript.segments) : toPlainText(transcript.title, transcript.segments);
        return new Response(body, {
          headers: {
            "content-type": format === "srt" ? "application/x-subrip; charset=utf-8" : "text/plain; charset=utf-8",
            "content-disposition": `attachment; filename="${slug(transcript.title)}.${format}"`,
            "cache-control": "private, no-store",
          },
        });
      },
    },
  },
});
