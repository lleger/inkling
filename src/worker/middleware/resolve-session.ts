import { inSpan } from "../telemetry";
import type { Env } from "../types";
import { getAuth } from "../auth";

export async function resolveSession(request: Request, env: Env, ctx?: ExecutionContext) {
  const auth = getAuth(env, request.url, ctx);
  const session = await inSpan(ctx, "auth.session", () =>
    auth.api.getSession({ headers: request.headers }),
  );
  if (session?.user) return { userId: session.user.id, userEmail: session.user.email };

  // Test-only bypass. Vite substitutes `import.meta.env.MODE` at build time,
  // so this branch is dead-code-eliminated from dev (`"development"`) and
  // production (`"production"`) bundles. Only the vitest build (`"test"`)
  // keeps it live, AND only when the test env explicitly opts in. An
  // operator who fat-fingers TEST_AUTH_BYPASS=1 in prod cannot reach this.
  if (import.meta.env.MODE === "test" && env.TEST_AUTH_BYPASS === "1") {
    const testUserId = request.headers.get("X-Test-User-Id");
    return {
      userId: testUserId || "test-user",
      userEmail: testUserId ? `${testUserId}@test.local` : "test@local",
    };
  }
  return null;
}
