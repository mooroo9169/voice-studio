import { createFileRoute } from "@tanstack/react-router";
import { getUsage } from "@/server/allowance";
import { memberFor } from "@/server/http";

// The caller's own characters this month.
export const Route = createFileRoute("/api/usage")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        const user = await memberFor(request);
        if (user instanceof Response) return user;
        const { month, used, allowance, remaining } = await getUsage(user.id);
        return Response.json({ month, used, allowance, remaining });
      },
    },
  },
});
