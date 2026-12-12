import { createFileRoute } from "@tanstack/react-router";
import { isAdmin } from "@every-app/sdk/server";
import { listMemberUsage } from "@/server/allowance";
import { memberFor } from "@/server/http";

// Every member's usage this month. Workspace admins only.
export const Route = createFileRoute("/api/admin/usage")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        const user = await memberFor(request);
        if (user instanceof Response) return user;
        if (!isAdmin(user)) return Response.json({ error: "Admins only" }, { status: 403 });
        return Response.json(await listMemberUsage());
      },
    },
  },
});
