import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "../../worker/http";
import { verifyAuthTotp } from "../../worker/routes/auth";

export const Route = createFileRoute("/api/auth/two-factor/verify-totp")({
  server: { handlers: { POST: verifyAuthTotp, ANY: () => methodNotAllowed("POST") } },
});
