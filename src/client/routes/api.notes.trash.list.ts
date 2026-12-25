import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "../../worker/http";
import { listTrash } from "../../worker/routes/notes";

export const Route = createFileRoute("/api/notes/trash/list")({
  server: { handlers: { GET: listTrash, ANY: () => methodNotAllowed("GET, HEAD") } },
});
