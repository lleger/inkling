import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "../../worker/http";
import { disableTwoFactor } from "../../worker/routes/auth";

export const Route = createFileRoute("/api/auth/two-factor/disable")({
  server: { handlers: { POST: disableTwoFactor, ANY: () => methodNotAllowed("POST") } },
});
