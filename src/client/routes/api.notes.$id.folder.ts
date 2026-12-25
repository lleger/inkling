import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "../../worker/http";
import { moveNote } from "../../worker/routes/notes";

export const Route = createFileRoute("/api/notes/$id/folder")({
  server: { handlers: { PUT: moveNote, ANY: () => methodNotAllowed("PUT") } },
});
