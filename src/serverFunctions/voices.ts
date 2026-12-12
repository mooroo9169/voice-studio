import { createServerFn } from "@tanstack/react-start";
import { memberMiddleware } from "@/serverFunctions/member";
import * as voices from "@/server/voices";

export const getVoices = createServerFn()
  .middleware([memberMiddleware])
  .handler(async ({ context }) => ({
    voices: voices.VOICES.map(({ model: _model, speaker: _speaker, ...voice }) => voice),
    favorites: await voices.listFavoriteIds(context.user.id),
  }));

export const setFavorite = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => voices.toggleFavoriteInput.parse(data))
  .handler(({ data, context }) => voices.setFavorite(context.user.id, data));
