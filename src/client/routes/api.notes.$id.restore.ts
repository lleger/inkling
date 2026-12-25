import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "../../worker/http";
import { restoreUserNote } from "../../worker/routes/notes";

export const Route = createFileRoute("/api/notes/$id/restore")({
  server: { handlers: { POST: restoreUserNote, ANY: () => methodNotAllowed("POST") } },
});
