import { createFileRoute } from "@tanstack/react-router";
import { generateRegisterOptions } from "../../worker/routes/auth";

export const Route = createFileRoute("/api/auth/passkey/generate-register-options")({
  server: { handlers: { ANY: generateRegisterOptions } },
});
