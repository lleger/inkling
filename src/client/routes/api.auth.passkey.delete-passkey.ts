import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "../../worker/http";
import { removePasskey } from "../../worker/routes/auth";

export const Route = createFileRoute("/api/auth/passkey/delete-passkey")({
  server: { handlers: { POST: removePasskey, ANY: () => methodNotAllowed("POST") } },
});
