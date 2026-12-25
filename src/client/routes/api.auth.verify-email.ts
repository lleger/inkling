import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "../../worker/http";
import { verifyEmail } from "../../worker/routes/auth";

export const Route = createFileRoute("/api/auth/verify-email")({
  server: { handlers: { GET: verifyEmail, ANY: () => methodNotAllowed("GET, HEAD") } },
});
