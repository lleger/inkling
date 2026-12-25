import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "../../worker/http";
import { readNote, editNote, trashNote } from "../../worker/routes/notes";

export const Route = createFileRoute("/api/notes/$id")({
  server: {
    handlers: {
      GET: readNote,
      PUT: editNote,
      DELETE: trashNote,
      ANY: () => methodNotAllowed("GET, HEAD, PUT, DELETE"),
    },
  },
});
