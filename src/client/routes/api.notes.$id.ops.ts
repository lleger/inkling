import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "../../worker/http";
import { submitNoteOps } from "../../worker/routes/notes";

export const Route = createFileRoute("/api/notes/$id/ops")({
  server: { handlers: { POST: submitNoteOps, ANY: () => methodNotAllowed("POST") } },
});
