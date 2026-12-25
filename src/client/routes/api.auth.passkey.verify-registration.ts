import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "../../worker/http";
import { verifyRegistration } from "../../worker/routes/auth";

export const Route = createFileRoute("/api/auth/passkey/verify-registration")({
  server: { handlers: { POST: verifyRegistration, ANY: () => methodNotAllowed("POST") } },
});
