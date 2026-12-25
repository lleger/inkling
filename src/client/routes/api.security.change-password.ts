import { createFileRoute } from "@tanstack/react-router";
import { requireSession } from "../../worker/middleware/session";
import { methodNotAllowed } from "../../worker/http";
import { changePassword } from "../../worker/routes/security";

export const Route = createFileRoute("/api/security/change-password")({
  server: {
    middleware: [requireSession],
    handlers: { POST: changePassword, ANY: () => methodNotAllowed("POST") },
  },
});
