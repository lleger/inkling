import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "../../worker/http";
import { requireSession } from "../../worker/middleware/session";
import { readSettings, writeSettings } from "../../worker/routes/settings";

export const Route = createFileRoute("/api/settings")({
  server: {
    middleware: [requireSession],
    handlers: {
      GET: ({ context }) => readSettings(context.env.DB, context.userId),
      PUT: ({ request, context }) => writeSettings(request, context.env.DB, context.userId),
      ANY: () => methodNotAllowed("GET, HEAD, PUT"),
    },
  },
});
