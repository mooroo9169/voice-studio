import { createFileRoute } from "@tanstack/react-router";
import { waitUntil } from "cloudflare:workers";
import { memberFor } from "@/server/http";
import { createTranscript, transcribe, uploadFields, validateUpload } from "@/server/transcripts";

// Upload a recording to transcribe. Transcription continues after the response.
export const Route = createFileRoute("/api/transcripts")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const user = await memberFor(request);
        if (user instanceof Response) return user;
        const declared = Number(request.headers.get("content-length") ?? 0);
        if (declared > 26 * 1024 * 1024) {
          return Response.json({ error: "Files can be up to 25 MB." }, { status: 400 });
        }
        let form: FormData;
        try {
          form = await request.formData();
        } catch {
          return Response.json({ error: "Choose a file to upload." }, { status: 400 });
        }
        const file = form.get("file");
        if (!(file instanceof File)) {
          return Response.json({ error: "Choose a file to upload." }, { status: 400 });
        }
        const invalid = validateUpload(file);
        if (invalid) return Response.json({ error: invalid }, { status: 400 });
        const fields = uploadFields.safeParse({
          title: form.get("title") ?? "",
          language: form.get("language") ?? undefined,
        });
        if (!fields.success) {
          return Response.json({ error: fields.error.issues[0]?.message ?? "Check the form" }, { status: 400 });
        }
        const id = await createTranscript(user.id, fields.data, file);
        waitUntil(transcribe(user.id, id));
        return Response.json({ id }, { status: 201 });
      },
    },
  },
});
