import { createFileRoute } from "@tanstack/react-router";
import { handleAuth } from "../../worker/routes/auth";

export const Route = createFileRoute("/api/auth/$")({ server: { handlers: { ANY: handleAuth } } });
