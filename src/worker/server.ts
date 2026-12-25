import { observe } from "./telemetry";
import start from "@tanstack/react-start/server-entry";
import type { WorkerContext } from "./http";
import type { Env } from "./types";

// The server entry reads Router's register, while middleware reads Start's.
type WorkerServer = { requestContext: WorkerContext };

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
  fetch(request: Request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (isScannerProbe(pathname)) {
      return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
    }
    return observe(request, ctx, async () => start.fetch(request, { context: { env, ctx } }));
  },
} satisfies ExportedHandler<Env>;

function isScannerProbe(pathname: string): boolean {
  const lowerPath = pathname.toLowerCase();
  return (
    lowerPath.endsWith(".php") ||
    lowerPath === "/.env" ||
    lowerPath.startsWith("/.env.") ||
    lowerPath.startsWith("/wp-") ||
    lowerPath === "/wordpress" ||
    lowerPath.startsWith("/wordpress/")
  );
}
