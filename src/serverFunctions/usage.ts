import { createServerFn } from "@tanstack/react-start";
import { setResponseStatus } from "@tanstack/react-start/server";
import { isAdmin } from "@every-app/sdk/server";
import { memberMiddleware } from "@/serverFunctions/member";
import * as allowance from "@/server/allowance";

/** The member's own usage, and whether they manage allowances. */
export const getMyUsage = createServerFn()
  .middleware([memberMiddleware])
  .handler(async ({ context }) => ({
    ...(await allowance.getUsage(context.user.id)),
    isAdmin: isAdmin(context.user),
  }));

function requireAdmin(user: { orgRole: string }) {
  if (isAdmin(user)) return;
  setResponseStatus(403);
  throw new Error("Only workspace admins can do this.");
}

export const getWorkspaceUsage = createServerFn()
  .middleware([memberMiddleware])
  .handler(async ({ context }) => {
    requireAdmin(context.user);
    return allowance.listMemberUsage();
  });

export const setDefaultAllowance = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => allowance.setDefaultInput.parse(data))
  .handler(async ({ data, context }) => {
    requireAdmin(context.user);
    await allowance.setDefaultAllowance(data.allowance);
  });

export const setAllowanceOverride = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => allowance.setOverrideInput.parse(data))
  .handler(async ({ data, context }) => {
    requireAdmin(context.user);
    return allowance.setOverride(data);
  });
