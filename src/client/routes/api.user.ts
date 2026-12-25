import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "../../worker/http";
import { requireSession } from "../../worker/middleware/session";

export const Route = createFileRoute("/api/user")({
  server: {
    middleware: [requireSession],
    handlers: {
      GET: ({ context }) => Response.json({ sub: context.userId, email: context.userEmail }),
      ANY: () => methodNotAllowed("GET, HEAD"),
    },
  },
});
