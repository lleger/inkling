import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "../../worker/http";
import { removeNote } from "../../worker/routes/notes";

export const Route = createFileRoute("/api/notes/$id/permanent")({
  server: { handlers: { DELETE: removeNote, ANY: () => methodNotAllowed("DELETE") } },
});
