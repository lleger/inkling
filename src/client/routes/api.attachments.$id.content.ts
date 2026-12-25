import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "../../worker/http";
import { downloadAttachment } from "../../worker/routes/attachments";

export const Route = createFileRoute("/api/attachments/$id/content")({
  server: { handlers: { GET: downloadAttachment, ANY: () => methodNotAllowed("GET, HEAD") } },
});
