import { createFileRoute } from "@tanstack/react-router";
import { requireSession } from "../../worker/middleware/session";
import { methodNotAllowed } from "../../worker/http";
import { changeEmail } from "../../worker/routes/security";

export const Route = createFileRoute("/api/security/change-email")({
  server: {
    middleware: [requireSession],
    handlers: { POST: changeEmail, ANY: () => methodNotAllowed("POST") },
  },
});
