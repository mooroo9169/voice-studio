import { createFileRoute } from "@tanstack/react-router";
import { memberFor, mp3, notFound, slug } from "@/server/http";
import { projectAudio } from "@/server/projects";

// The whole project as one MP3, paragraphs in order, for its owner only.
export const Route = createFileRoute("/api/projects/$id/audio")({
  server: {
    handlers: {
      GET: async ({ request, params }: { request: Request; params: { id: string } }) => {
        const user = await memberFor(request);
        if (user instanceof Response) return user;
        const audio = /^[0-9a-f-]{36}$/.test(params.id) ? await projectAudio(user.id, params.id) : { status: "missing" as const };
        if (audio.status === "missing") return notFound();
        if (audio.status === "incomplete") {
          return Response.json({ error: "Generate every paragraph first." }, { status: 409 });
        }
        const download = new URL(request.url).searchParams.has("download");
        return mp3(audio.body, `${slug(audio.title)}.mp3`, download);
      },
    },
  },
});
