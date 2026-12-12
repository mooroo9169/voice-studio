import { createServerFn } from "@tanstack/react-start";
import { memberMiddleware } from "@/serverFunctions/member";
import * as projects from "@/server/projects";

export const listProjects = createServerFn()
  .middleware([memberMiddleware])
  .handler(({ context }) => projects.listProjects(context.user.id));

export const createProject = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => projects.createProjectInput.parse(data))
  .handler(({ data, context }) => projects.createProject(context.user.id, data));

export const getProject = createServerFn()
  .middleware([memberMiddleware])
  .validator((data: unknown) => projects.projectIdInput.parse(data))
  .handler(({ data, context }) => projects.getProject(context.user.id, data.id));

export const updateProject = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => projects.updateProjectInput.parse(data))
  .handler(({ data, context }) => projects.updateProject(context.user.id, data));

export const deleteProject = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => projects.projectIdInput.parse(data))
  .handler(({ data, context }) => projects.deleteProject(context.user.id, data.id));

export const addParagraph = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => projects.addParagraphInput.parse(data))
  .handler(({ data, context }) => projects.addParagraph(context.user.id, data));

export const updateParagraph = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => projects.updateParagraphInput.parse(data))
  .handler(({ data, context }) => projects.updateParagraph(context.user.id, data));

export const moveParagraph = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => projects.moveParagraphInput.parse(data))
  .handler(({ data, context }) => projects.moveParagraph(context.user.id, data));

export const deleteParagraph = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => projects.paragraphIdInput.parse(data))
  .handler(({ data, context }) => projects.deleteParagraph(context.user.id, data.id));

export const generateProject = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => projects.projectIdInput.parse(data))
  .handler(({ data, context }) => projects.generateProject(context.user.id, data.id));
