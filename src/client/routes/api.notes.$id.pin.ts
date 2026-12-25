import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "../../worker/http";
import { pinNote } from "../../worker/routes/notes";

export const Route = createFileRoute("/api/notes/$id/pin")({
  server: { handlers: { PUT: pinNote, ANY: () => methodNotAllowed("PUT") } },
});
