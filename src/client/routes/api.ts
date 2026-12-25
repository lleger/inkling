import { createFileRoute } from "@tanstack/react-router";
import { createMiddleware } from "@tanstack/react-start";

// Catch handler failures before Start formats them as framework errors.
const apiErrors = createMiddleware().server(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (error instanceof Response) throw error;
    console.error("[worker] unhandled error:", error);
    return Response.json({ error: "Internal server error" }, { status: 500 });
  }
});

export const Route = createFileRoute("/api")({
  server: {
    middleware: [apiErrors],
    handlers: { ANY: () => Response.json({ error: "Not found" }, { status: 404 }) },
  },
});
