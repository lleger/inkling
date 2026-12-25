import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "../../worker/http";
import { updateFolderIcon } from "../../worker/routes/folders";

export const Route = createFileRoute("/api/folders/icon")({
  server: { handlers: { PUT: updateFolderIcon, ANY: () => methodNotAllowed("PUT") } },
});
