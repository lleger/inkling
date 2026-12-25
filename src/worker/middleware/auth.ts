import { createMiddleware } from "hono/factory";
import { getExecutionContext } from "../context";
import type { Env } from "../types";
import { resolveSession } from "./resolve-session";

type AuthVars = {
  userId: string;
  userEmail: string;
};

export const authMiddleware = createMiddleware<{
  Bindings: Env;
  Variables: AuthVars;
}>(async (c, next) => {
  const user = await resolveSession(c.req.raw, c.env, getExecutionContext(c));
  if (!user) return c.json({ error: "Unauthorized" }, 401);
  c.set("userId", user.userId);
  c.set("userEmail", user.userEmail);
  return next();
});
