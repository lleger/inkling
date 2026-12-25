import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "../../worker/http";
import { signUpWithEmail } from "../../worker/routes/auth";

export const Route = createFileRoute("/api/auth/sign-up/email")({
  server: { handlers: { POST: signUpWithEmail, ANY: () => methodNotAllowed("POST") } },
});
