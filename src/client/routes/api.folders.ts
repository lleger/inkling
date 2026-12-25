import { createFileRoute } from "@tanstack/react-router";
import { requireSession } from "../../worker/middleware/session";
import { methodNotAllowed } from "../../worker/http";
import { listFolders } from "../../worker/routes/folders";

export const Route = createFileRoute("/api/folders")({
  server: {
    middleware: [requireSession],
    handlers: { GET: listFolders, ANY: () => methodNotAllowed("GET, HEAD") },
  },
});
