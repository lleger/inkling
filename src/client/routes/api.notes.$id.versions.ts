import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "../../worker/http";
import { listVersions } from "../../worker/routes/notes";

export const Route = createFileRoute("/api/notes/$id/versions")({
  server: { handlers: { GET: listVersions, ANY: () => methodNotAllowed("GET, HEAD") } },
});
