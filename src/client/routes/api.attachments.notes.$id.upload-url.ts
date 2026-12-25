import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "../../worker/http";
import { prepareUpload } from "../../worker/routes/attachments";

export const Route = createFileRoute("/api/attachments/notes/$id/upload-url")({
  server: { handlers: { POST: prepareUpload, ANY: () => methodNotAllowed("POST") } },
});
