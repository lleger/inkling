import { createFileRoute } from "@tanstack/react-router";
import { requireSession } from "../../worker/middleware/session";

// Unknown API paths must never fall through to the HTML app shell.
export const Route = createFileRoute("/api/$")({
  server: {
    middleware: [requireSession],
    handlers: {
      ANY: () => Response.json({ error: "Not found" }, { status: 404 }),
    },
  },
});
