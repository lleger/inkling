import { createFileRoute } from "@tanstack/react-router";
import { requireSession } from "../../worker/middleware/session";
import { methodNotAllowed } from "../../worker/http";
import { uploadAttachment } from "../../worker/routes/attachments";

export const Route = createFileRoute("/api/attachments/uploads/$token")({
  server: {
    middleware: [requireSession],
    handlers: { PUT: uploadAttachment, ANY: () => methodNotAllowed("PUT") },
  },
});
