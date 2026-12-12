import { createFileRoute } from "@tanstack/react-router";
import { env } from "cloudflare:workers";
import { memberFor, mp3, notFound } from "@/server/http";
import { generationKey, getGeneration } from "@/server/speech";

// A generation's MP3, for its owner only.
export const Route = createFileRoute("/api/audio/gen/$id")({
  server: {
    handlers: {
      GET: async ({ request, params }: { request: Request; params: { id: string } }) => {
        const user = await memberFor(request);
        if (user instanceof Response) return user;
        const generation = await getGeneration(user.id, params.id);
        if (!generation) return notFound();
        const object = await env.audio.get(generationKey(user.id, generation.id));
        if (!object) return notFound();
        const day = new Date(generation.createdAt).toISOString().slice(0, 10);
        const download = new URL(request.url).searchParams.has("download");
        return mp3(object.body, `speech-${day}-${generation.id.slice(0, 8)}.mp3`, download);
      },
    },
  },
});
