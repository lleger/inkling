import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "../../worker/http";
import { getBacklinks } from "../../worker/routes/notes";

export const Route = createFileRoute("/api/notes/$id/backlinks")({
  server: { handlers: { GET: getBacklinks, ANY: () => methodNotAllowed("GET, HEAD") } },
});
