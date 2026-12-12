import { createServerFn } from "@tanstack/react-start";
import { memberMiddleware } from "@/serverFunctions/member";
import * as speech from "@/server/speech";

export const createSpeech = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => speech.createSpeechInput.parse(data))
  .handler(({ data, context }) => speech.createSpeech(context.user.id, data));

export const listGenerations = createServerFn()
  .middleware([memberMiddleware])
  .validator((data: unknown) => speech.listGenerationsInput.parse(data ?? {}))
  .handler(({ data, context }) => speech.listGenerations(context.user.id, data));

export const getGeneration = createServerFn()
  .middleware([memberMiddleware])
  .validator((data: unknown) => speech.generationIdInput.parse(data))
  .handler(({ data, context }) => speech.getGeneration(context.user.id, data.id));

export const deleteGeneration = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => speech.generationIdInput.parse(data))
  .handler(({ data, context }) => speech.deleteGeneration(context.user.id, data.id));
