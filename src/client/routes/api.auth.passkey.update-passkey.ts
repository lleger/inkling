import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "../../worker/http";
import { handleAuth } from "../../worker/routes/auth";

export const Route = createFileRoute("/api/auth/passkey/update-passkey")({
  server: { handlers: { POST: handleAuth, ANY: () => methodNotAllowed("POST") } },
});
