import { createFileRoute } from "@tanstack/react-router";
import { requireSession } from "../../worker/middleware/session";
import { methodNotAllowed } from "../../worker/http";
import { getStepUp } from "../../worker/routes/security";

export const Route = createFileRoute("/api/security/step-up")({
  server: {
    middleware: [requireSession],
    handlers: { GET: getStepUp, ANY: () => methodNotAllowed("GET, HEAD") },
  },
});
