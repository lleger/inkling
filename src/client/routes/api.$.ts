import { createFileRoute } from "@tanstack/react-router";
import api from "../../worker";

// Keep unmigrated endpoints on Hono until each has a more specific Start route.
export const Route = createFileRoute("/api/$")({
  server: {
    handlers: {
      ANY: ({ request, context }) => api.fetch(request, context.env, context.ctx),
    },
  },
});
