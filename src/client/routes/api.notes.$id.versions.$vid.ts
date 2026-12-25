import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "../../worker/http";
import { readVersion } from "../../worker/routes/notes";

export const Route = createFileRoute("/api/notes/$id/versions/$vid")({
  server: { handlers: { GET: readVersion, ANY: () => methodNotAllowed("GET, HEAD") } },
});
