import start from "@tanstack/react-start/server-entry";
import api from "./index";
import type { Env } from "./types";

export default {
  fetch(request, env, ctx) {
    const path = new URL(request.url).pathname;
    if (path === "/api" || path.startsWith("/api/")) {
      return api.fetch(request, env, ctx);
    }
    return start.fetch(request);
  },
} satisfies ExportedHandler<Env>;
