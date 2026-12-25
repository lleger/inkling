import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "../../worker/http";
import { resetPassword } from "../../worker/routes/auth";

export const Route = createFileRoute("/api/auth/reset-password")({
  server: { handlers: { POST: resetPassword, ANY: () => methodNotAllowed("POST") } },
});
