import { createFileRoute } from "@tanstack/react-router";
import { requireSession } from "../../worker/middleware/session";

export const Route = createFileRoute("/api/user")({
  server: {
    middleware: [requireSession],
    handlers: {
      GET: ({ context }) => Response.json({ sub: context.userId, email: context.userEmail }),
      ANY: () => new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } }),
    },
  },
});
