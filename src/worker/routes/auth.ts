import { type AuthRequest } from "../http";
import { eq } from "drizzle-orm";
import { jwtVerify } from "jose";
import { getAuth } from "../auth";
import { makeDb } from "../db/client";
import { passkey, user, verification } from "../db/schema";
import { requireStepUp, securityNotice } from "../security";

// Sign-up is wrapped to prevent account-enumeration: every response body is
// identical (200 + a fixed message). Legitimate sign-ups still get a
// session cookie via the Set-Cookie header, so auto-sign-in works.
// Failure cases (email not on allowlist, email already exists, etc.) get
// the same body and no cookie. An attacker probing the endpoint can only
// learn whether they got a cookie — same as the inevitable side-effect of
// "you are now signed in."
export async function signUpWithEmail({ request, context: { env, ctx } }: AuthRequest) {
  const auth = getAuth(env, request.url, ctx);
  let setCookies: string[] = [];
  try {
    const upstream = await auth.handler(request);
    if (upstream.ok) {
      setCookies = upstream.headers.getSetCookie?.() ?? [];
    }
  } catch (err) {
    // Better-auth throws on validation/allowlist failure. Swallow — the
    // generic 200 below already hides outcome from the client. Logged
    // server-side for debugging.
    console.error("[sign-up] upstream error:", err);
  }
  const headers = new Headers({ "content-type": "application/json" });
  for (const v of setCookies) headers.append("set-cookie", v);
  // Body is identical for every outcome — frontend distinguishes by
  // calling getSession() afterwards.
  return new Response(JSON.stringify({}), { status: 200, headers });
}

export async function resetPassword({ request, context: { env, ctx } }: AuthRequest) {
  const body = (await request
    .clone()
    .json()
    .catch(() => null)) as { token?: string } | null;
  const token = body?.token || new URL(request.url).searchParams.get("token");
  if (token) {
    const db = makeDb(env.DB);
    const [resetToken] = await db
      .select({ userId: verification.value })
      .from(verification)
      .where(eq(verification.identifier, `reset-password:${token}`))
      .limit(1);
    if (resetToken) {
      const [account] = await db
        .select({ twoFactorEnabled: user.twoFactorEnabled })
        .from(user)
        .where(eq(user.id, resetToken.userId))
        .limit(1);
      const [existingPasskey] = await db
        .select({ id: passkey.id })
        .from(passkey)
        .where(eq(passkey.userId, resetToken.userId))
        .limit(1);
      if (existingPasskey && !account?.twoFactorEnabled) {
        return Response.json(
          {
            error:
              "This account uses passkeys. Use a passkey to sign in, or contact support for high-risk recovery.",
          },
          { status: 403 },
        );
      }
    }
  }

  return getAuth(env, request.url, ctx).handler(request);
}

export async function verifyEmail({ request, context: { env, ctx } }: AuthRequest) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token");
  if (token) {
    try {
      const jwt = await jwtVerify(token, new TextEncoder().encode(env.BETTER_AUTH_SECRET), {
        algorithms: ["HS256"],
      });
      const requestType = jwt.payload.requestType;
      if (requestType === "change-email-confirmation") {
        url.searchParams.set("callbackURL", "/settings/security?emailChange=check-new-email");
      } else if (requestType === "change-email-verification") {
        url.searchParams.set("callbackURL", "/settings/security?emailChange=changed");
      }
    } catch {
      // Better Auth will return the authoritative invalid/expired-token response.
    }
  }
  return getAuth(env, request.url, ctx).handler(new Request(url, request));
}

export async function generateRegisterOptions({ request, context: { env, ctx } }: AuthRequest) {
  const stepUp = await requireStepUp(env, request, ctx);
  if (!stepUp.ok) return stepUp.response;
  return getAuth(env, request.url, ctx).handler(request);
}

export async function removePasskey({ request, context: { env, ctx } }: AuthRequest) {
  const stepUp = await requireStepUp(env, request, ctx);
  if (!stepUp.ok) return stepUp.response;
  const body = (await request
    .clone()
    .json()
    .catch(() => null)) as { id?: string } | null;
  const db = makeDb(env.DB);
  const [account] = await db
    .select({ twoFactorEnabled: user.twoFactorEnabled })
    .from(user)
    .where(eq(user.id, stepUp.session.user.id))
    .limit(1);
  const existingPasskeys = await db
    .select({ id: passkey.id })
    .from(passkey)
    .where(eq(passkey.userId, stepUp.session.user.id))
    .limit(2);
  if (body?.id && existingPasskeys.length <= 1 && !account?.twoFactorEnabled) {
    return Response.json(
      {
        error: "Add another passkey or enable authenticator app 2FA before removing this passkey.",
      },
      { status: 400 },
    );
  }
  const res = await getAuth(env, request.url, ctx).handler(request);
  if (res.ok) {
    securityNotice(
      env,
      ctx,
      stepUp.session.user.email,
      "Inkling passkey removed",
      "Passkey removed",
      "A passkey was removed from your Inkling account. If this wasn't you, reset your password and review your account security.",
    );
  }
  return res;
}

export async function disableTwoFactor({ request, context: { env, ctx } }: AuthRequest) {
  const stepUp = await requireStepUp(env, request, ctx);
  if (!stepUp.ok) return stepUp.response;
  const [existingPasskey] = await makeDb(env.DB)
    .select({ id: passkey.id })
    .from(passkey)
    .where(eq(passkey.userId, stepUp.session.user.id))
    .limit(1);
  if (!existingPasskey) {
    return Response.json(
      { error: "Add a passkey before disabling authenticator app 2FA." },
      { status: 400 },
    );
  }
  const res = await getAuth(env, request.url, ctx).handler(request);
  if (res.ok) {
    securityNotice(
      env,
      ctx,
      stepUp.session.user.email,
      "Inkling two-factor authentication disabled",
      "Two-factor authentication disabled",
      "Authenticator app 2FA was disabled for your Inkling account. If this wasn't you, reset your password and review your account security.",
    );
  }
  return res;
}

export async function verifyAuthTotp({ request, context: { env, ctx } }: AuthRequest) {
  const session = await getAuth(env, request.url, ctx).api.getSession({
    headers: request.headers,
  });
  const wasDisabled =
    session?.user && !(session.user as { twoFactorEnabled?: boolean }).twoFactorEnabled;
  const res = await getAuth(env, request.url, ctx).handler(request);
  if (res.ok && session?.user?.email && wasDisabled) {
    securityNotice(
      env,
      ctx,
      session.user.email,
      "Inkling two-factor authentication enabled",
      "Two-factor authentication enabled",
      "Authenticator app 2FA was enabled for your Inkling account. If this wasn't you, review your account security.",
    );
  }
  return res;
}

export async function verifyRegistration({ request, context: { env, ctx } }: AuthRequest) {
  const session = await requireStepUp(env, request, ctx);
  if (!session.ok) return session.response;
  const res = await getAuth(env, request.url, ctx).handler(request);
  if (res.ok) {
    securityNotice(
      env,
      ctx,
      session.session.user.email,
      "New Inkling passkey added",
      "New passkey added",
      "A new passkey was added to your Inkling account. If this wasn't you, remove it and reset your password.",
    );
  }
  return res;
}

export async function handleAuth({ request, context: { env, ctx } }: AuthRequest) {
  const auth = getAuth(env, request.url, ctx);
  try {
    return await auth.handler(request);
  } catch (err) {
    console.error("[auth] handler threw:", err);
    return Response.json(
      { error: "Authentication request failed. Please try again." },
      { status: 500 },
    );
  }
}
