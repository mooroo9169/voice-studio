import { getEveryAppUser, type EveryAppUser } from "@every-app/sdk/server";
import { env } from "cloudflare:workers";
import { ensureMember } from "@/server/allowance";

/** The member behind a server route's request, or a 401 response. */
export async function memberFor(request: Request): Promise<EveryAppUser | Response> {
  const user = await getEveryAppUser(request, env);
  if (!user) return Response.json({ error: "Sign in through your Gateway." }, { status: 401 });
  await ensureMember(user);
  return user;
}

export function notFound(): Response {
  return Response.json({ error: "Not found" }, { status: 404 });
}

/** An MP3 response; `download` names the file for saving. */
export function mp3(body: ReadableStream | Uint8Array, fileName: string, download: boolean): Response {
  return new Response(body as BodyInit, {
    headers: {
      "content-type": "audio/mpeg",
      "cache-control": "private, no-store",
      ...(download ? { "content-disposition": `attachment; filename="${fileName}"` } : {}),
    },
  });
}

/** "The Lighthouse Keeper" as "the-lighthouse-keeper". */
export function slug(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "audio"
  );
}
