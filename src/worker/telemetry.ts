// Only emit templates, never URL fragments, search terms, keys, or exception text.
const routes = [
  "health",
  "user",
  "settings",
  "og",
  "folders",
  "folders/icon",
  "notes",
  "notes/trash/list",
  "notes/:id",
  "notes/:id/backlinks",
  "notes/:id/folder",
  "notes/:id/ops",
  "notes/:id/permanent",
  "notes/:id/pin",
  "notes/:id/restore",
  "notes/:id/versions",
  "notes/:id/versions/:vid",
  "notes/:id/versions/:vid/restore",
  "attachments/notes/:id",
  "attachments/notes/:id/upload-url",
  "attachments/uploads/:token",
  "attachments/:id",
  "attachments/:id/content",
  "auth/sign-in/email",
  "auth/sign-up/email",
  "auth/get-session",
  "auth/sign-out",
  "auth/verify-email",
  "auth/reset-password",
  "auth/request-password-reset",
  "security/change-email",
  "security/change-password",
  "security/step-up",
  "security/step-up/totp",
  "security/step-up/fresh-session",
].map((path) => ({
  route: "/api/" + path,
  pattern: new RegExp("^/api/" + path.replace(/:\w+/g, "[^/]+") + "/?$"),
}));

export function describeRequest(request: Request) {
  const url = new URL(request.url);
  const route =
    routes.find((r) => r.pattern.test(url.pathname))?.route ??
    (url.pathname.startsWith("/api/auth/") ? "/api/auth/*" : "/other");
  const method = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"].includes(
    request.method,
  )
    ? request.method
    : "OTHER";
  const operation =
    route === "/api/notes" && method === "GET" && url.searchParams.has("q")
      ? "notes.search"
      : method + " " + route;
  return { route, method, operation };
}

// Workers supplies the OpenTelemetry-compatible span lifecycle and propagates
// context to D1, R2 and fetch. Local test contexts have no tracing binding.
export function inSpan<T>(
  ctx: ExecutionContext | undefined,
  name: string,
  run: (span?: Span) => Promise<T>,
): Promise<T> {
  if (!ctx?.tracing) return run();
  return ctx.tracing.enterSpan(name, async (span) => {
    try {
      return await run(span);
    } catch (error) {
      span.setAttribute("error.type", "operation_failed");
      throw error;
    }
  });
}

export function observe(request: Request, ctx: ExecutionContext, run: () => Promise<Response>) {
  const fields = describeRequest(request);
  const started = Date.now();
  const requestId = crypto.randomUUID();
  return inSpan(ctx, fields.operation, async (span) => {
    let status = 500;
    try {
      const response = await run();
      status = response.status;
      return response;
    } finally {
      span?.setAttribute("http.route", fields.route);
      span?.setAttribute("http.response.status_code", status);
      if (status >= 500) span?.setAttribute("error.type", String(status));
      const traceId = (
        span as (Span & { spanContext?: () => { traceId: string } }) | undefined
      )?.spanContext?.().traceId;
      const event = {
        message: "inkling.request",
        ...fields,
        requestId,
        traceId,
        status,
        durationMs: Date.now() - started,
        outcome: status >= 500 ? "error" : status >= 400 ? "client_error" : "ok",
      };
      if (status >= 500) console.error(event);
      else console.log(event);
    }
  });
}
