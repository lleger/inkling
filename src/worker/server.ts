import start from "@tanstack/react-start/server-entry";
import type { Env } from "./types";

// The server entry reads Router's register, while middleware reads Start's.
type WorkerServer = { requestContext: { env: Env; ctx: ExecutionContext } };

declare module "@tanstack/react-start" {
  interface Register {
    server: WorkerServer;
  }
}

declare module "@tanstack/react-router" {
  interface Register {
    server: WorkerServer;
  }
}

export default {
  fetch(request, env, ctx) {
    return start.fetch(request, { context: { env, ctx } });
  },
} satisfies ExportedHandler<Env>;
