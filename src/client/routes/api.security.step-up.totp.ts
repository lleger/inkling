import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "../../worker/http";
import { verifyTotp } from "../../worker/routes/security";

export const Route = createFileRoute("/api/security/step-up/totp")({
  server: { handlers: { POST: verifyTotp, ANY: () => methodNotAllowed("POST") } },
});
