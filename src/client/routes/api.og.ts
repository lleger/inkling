import { createFileRoute } from "@tanstack/react-router";
import { requireSession } from "../../worker/middleware/session";
import { methodNotAllowed } from "../../worker/http";
import { getPreview } from "../../worker/routes/og";

export const Route = createFileRoute("/api/og")({
  server: {
    middleware: [requireSession],
    handlers: { GET: getPreview, ANY: () => methodNotAllowed("GET, HEAD") },
  },
});
