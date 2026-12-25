import { createMiddleware } from "@tanstack/react-start";
import { resolveSession } from "./resolve-session";

export const requireSession = createMiddleware().server(async ({ request, context, next }) => {
  const user = await resolveSession(request, context.env, context.ctx);
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  return next({ context: user });
});
