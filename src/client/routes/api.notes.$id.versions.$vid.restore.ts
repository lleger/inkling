import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "../../worker/http";
import { restoreVersion } from "../../worker/routes/notes";

export const Route = createFileRoute("/api/notes/$id/versions/$vid/restore")({
  server: { handlers: { POST: restoreVersion, ANY: () => methodNotAllowed("POST") } },
});
