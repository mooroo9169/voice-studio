import { createFileRoute } from "@tanstack/react-router";
import { env } from "cloudflare:workers";
import { memberFor, mp3, notFound } from "@/server/http";
import { synthesize } from "@/server/synthesize";
import { findVoice } from "@/server/voices";

const SAMPLE_TEXT = {
  English: "Hi there. This is how I sound reading your words aloud.",
  Spanish: "Hola. Así suena mi voz cuando leo tus textos en voz alta.",
};

// A short sample of a catalogue voice, made once and kept. Not counted.
export const Route = createFileRoute("/api/audio/voice/$voiceId")({
  server: {
    handlers: {
      GET: async ({ request, params }: { request: Request; params: { voiceId: string } }) => {
        const user = await memberFor(request);
        if (user instanceof Response) return user;
        const voice = findVoice(params.voiceId);
        if (!voice) return notFound();
        const key = `voices/${voice.id}.mp3`;
        const cached = await env.audio.get(key);
        if (cached) return mp3(cached.body, `${voice.id}.mp3`, false);
        try {
          const audio = await synthesize(SAMPLE_TEXT[voice.language], voice);
          await env.audio.put(key, audio, { httpMetadata: { contentType: "audio/mpeg" } });
          return mp3(audio, `${voice.id}.mp3`, false);
        } catch (error) {
          console.error("voice sample failed", error);
          return Response.json({ error: "The sample couldn't be made right now." }, { status: 502 });
        }
      },
    },
  },
});
