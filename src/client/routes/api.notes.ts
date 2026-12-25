import { createFileRoute } from "@tanstack/react-router";
import { requireSession } from "../../worker/middleware/session";
import { methodNotAllowed } from "../../worker/http";
import { listUserNotes, createUserNote } from "../../worker/routes/notes";

export const Route = createFileRoute("/api/notes")({
  server: {
    middleware: [requireSession],
    handlers: {
      GET: listUserNotes,
      POST: createUserNote,
      ANY: () => methodNotAllowed("GET, HEAD, POST"),
    },
  },
});
