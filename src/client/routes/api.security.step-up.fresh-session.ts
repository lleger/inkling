import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "../../worker/http";
import { verifyFreshSession } from "../../worker/routes/security";

export const Route = createFileRoute("/api/security/step-up/fresh-session")({
  server: { handlers: { POST: verifyFreshSession, ANY: () => methodNotAllowed("POST") } },
});
