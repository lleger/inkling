import { createFileRoute } from "@tanstack/react-router";
import { requireSession } from "../../worker/middleware/session";
import { methodNotAllowed } from "../../worker/http";
import { getAttachments } from "../../worker/routes/attachments";

export const Route = createFileRoute("/api/attachments/notes/$id")({
  server: {
    middleware: [requireSession],
    handlers: { GET: getAttachments, ANY: () => methodNotAllowed("GET, HEAD") },
  },
});
