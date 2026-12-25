import { type ApiRequest, parseJson } from "../http";
import { z } from "zod";
import type { Env } from "../types";
import {
  createStepUp,
  getAuthSession,
  hasValidStepUp,
  isFreshSession,
  requireStepUp,
  securityNotice,
} from "../security";
import { getAuth } from "../auth";

function isAllowedEmail(env: Env, email: string) {
  if (env.SIGNUP_MODE !== "allowlist") return true;
  const allowlist = new Set(
    (env.ALLOWED_EMAILS ?? "").split(",").flatMap((value) => {
      const allowedEmail = value.trim().toLowerCase();
      return allowedEmail ? [allowedEmail] : [];
    }),
  );
  return allowlist.has(email.trim().toLowerCase());
}

export async function getStepUp({ request, context: { env, ctx } }: ApiRequest) {
  const session = await getAuthSession(env, request, ctx);
  if (!session?.session) return Response.json({ verified: false }, { status: 401 });
  return Response.json({
    verified: isFreshSession(session) || (await hasValidStepUp(env, session)),
  });
}

export async function verifyFreshSession({ request, context: { env, ctx } }: ApiRequest) {
  const session = await getAuthSession(env, request, ctx);
  if (!session?.session) return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (!isFreshSession(session))
    return Response.json({ error: "Fresh sign-in required" }, { status: 403 });
  await createStepUp(env, session);
  return Response.json({ verified: true });
}

export async function verifyTotp({ request, context: { env, ctx } }: ApiRequest) {
  const body = await parseJson(request, z.object({ code: z.string().min(1) }));
  if (body instanceof Response) return body;
  const session = await getAuthSession(env, request, ctx);
  if (!session?.session) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const authUrl = new URL(request.url);
  authUrl.pathname = "/api/auth/two-factor/verify-totp";
  const upstream = await getAuth(env, request.url, ctx).handler(
    new Request(authUrl, {
      method: "POST",
      headers: request.headers,
      body: JSON.stringify({ code: body.code }),
    }),
  );

  if (!upstream.ok) return Response.json({ error: "Invalid authenticator code" }, { status: 401 });
  await createStepUp(env, session);
  return Response.json({ verified: true });
}

export async function changePassword({ request, context: { env, ctx } }: ApiRequest) {
  const body = await parseJson(
    request,
    z.object({
      currentPassword: z.string().min(1),
      newPassword: z.string().min(1),
      revokeOtherSessions: z.boolean().optional(),
    }),
  );
  if (body instanceof Response) return body;
  const stepUp = await requireStepUp(env, request, ctx);
  if (!stepUp.ok) return stepUp.response;

  const authUrl = new URL(request.url);
  authUrl.pathname = "/api/auth/change-password";
  const res = await getAuth(env, request.url, ctx).handler(
    new Request(authUrl, {
      method: "POST",
      headers: request.headers,
      body: JSON.stringify(body),
    }),
  );
  if (res.ok) {
    securityNotice(
      env,
      ctx,
      stepUp.session.user.email,
      "Your Inkling password was changed",
      "Password changed",
      "Your Inkling password was changed from Settings. If this wasn't you, reset your password and review your account security.",
    );
  }
  return res;
}

export async function changeEmail({ request, context: { env, ctx } }: ApiRequest) {
  const body = await parseJson(
    request,
    z.object({
      newEmail: z.email(),
      callbackURL: z.string().optional(),
    }),
  );
  if (body instanceof Response) return body;

  if (!isAllowedEmail(env, body.newEmail)) {
    return Response.json({ error: "This email is not on the allowlist." }, { status: 403 });
  }

  const stepUp = await requireStepUp(env, request, ctx);
  if (!stepUp.ok) return stepUp.response;

  const authUrl = new URL(request.url);
  authUrl.pathname = "/api/auth/change-email";
  return getAuth(env, request.url, ctx).handler(
    new Request(authUrl, {
      method: "POST",
      headers: request.headers,
      body: JSON.stringify(body),
    }),
  );
}
