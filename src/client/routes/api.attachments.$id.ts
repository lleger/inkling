import { createFileRoute } from "@tanstack/react-router";
import { requireSession } from "../../worker/middleware/session";
import { methodNotAllowed } from "../../worker/http";
import { removeAttachment } from "../../worker/routes/attachments";

export const Route = createFileRoute("/api/attachments/$id")({
  server: {
    middleware: [requireSession],
    handlers: { DELETE: removeAttachment, ANY: () => methodNotAllowed("DELETE") },
  },
});
