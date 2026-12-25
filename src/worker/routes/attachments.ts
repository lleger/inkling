import { type ApiRequest, parseJson } from "../http";
import { MAX_ATTACHMENT_BYTES, uploadUrlSchema } from "../../shared/payloads";
import {
  createAttachment,
  deleteAttachmentRecord,
  getAttachmentRecord,
  getNote,
  listAttachments,
  updateNote,
} from "../db/queries";

const UPLOAD_TOKEN_TTL_MS = 10 * 60 * 1000;

interface UploadTokenPayload {
  id: string;
  userId: string;
  noteId: string;
  objectKey: string;
  filename: string;
  contentType: string;
  size: number;
  exp: number;
}

export async function getAttachments({ context: { env, userId }, params }: ApiRequest<"id">) {
  const note = await getNote(env.DB, userId, params.id);
  if (!note) return Response.json({ error: "Not found" }, { status: 404 });
  const attachments = await listAttachments(env.DB, userId, note.id);
  return Response.json({ attachments });
}

export async function prepareUpload({
  request,
  context: { env, userId },
  params,
}: ApiRequest<"id">) {
  const body = await parseJson(request, uploadUrlSchema);
  if (body instanceof Response) return body;
  const note = await getNote(env.DB, userId, params.id);
  if (!note) return Response.json({ error: "Not found" }, { status: 404 });

  const id = crypto.randomUUID().replace(/-/g, "");
  const contentType = body.contentType || "application/octet-stream";
  const objectKey = `users/${userId}/notes/${note.id}/${id}`;
  const payload: UploadTokenPayload = {
    id,
    userId,
    noteId: note.id,
    objectKey,
    filename: body.filename,
    contentType,
    size: body.size,
    exp: Date.now() + UPLOAD_TOKEN_TTL_MS,
  };
  const token = await signUploadToken(payload, env.BETTER_AUTH_SECRET || "");

  return Response.json({
    attachment: {
      id,
      note_id: note.id,
      filename: body.filename,
      content_type: contentType,
      size: body.size,
      created_at: new Date().toISOString(),
      url: `/api/attachments/${id}/content`,
    },
    uploadUrl: `/api/attachments/uploads/signed?token=${encodeURIComponent(token)}`,
    method: "PUT",
    expiresAt: new Date(payload.exp).toISOString(),
  });
}

export async function uploadAttachment({
  request,
  context: { env, userId },
  params,
}: ApiRequest<"token">) {
  const payload = await verifyUploadToken(
    params.token === "signed"
      ? (new URL(request.url).searchParams.get("token") ?? "")
      : params.token,
    env.BETTER_AUTH_SECRET || "",
  );
  if (!payload || payload.exp < Date.now())
    return Response.json({ error: "Upload URL expired" }, { status: 401 });
  if (payload.userId !== userId) return Response.json({ error: "Forbidden" }, { status: 403 });

  const length = Number(request.headers.get("content-length") || "0");
  if (!Number.isFinite(length) || length !== payload.size) {
    return Response.json({ error: "Invalid upload size" }, { status: 400 });
  }
  if (length > MAX_ATTACHMENT_BYTES)
    return Response.json({ error: "File too large" }, { status: 413 });

  await env.ATTACHMENTS.put(payload.objectKey, request.body, {
    httpMetadata: {
      contentType: payload.contentType,
      contentDisposition: contentDisposition(payload.filename, isPreviewable(payload.contentType)),
    },
    customMetadata: {
      userId: payload.userId,
      noteId: payload.noteId,
      filename: payload.filename,
    },
  });

  const attachment = await createAttachment(env.DB, payload.userId, payload.noteId, payload);
  return Response.json({ attachment }, { status: 201 });
}

export async function downloadAttachment({ context: { env, userId }, params }: ApiRequest<"id">) {
  const record = await getAttachmentRecord(env.DB, userId, params.id);
  if (!record) return Response.json({ error: "Not found" }, { status: 404 });
  const object = await env.ATTACHMENTS.get(record.objectKey);
  if (!object) return Response.json({ error: "Not found" }, { status: 404 });

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("etag", object.httpEtag);
  headers.set("content-type", record.contentType);
  headers.set("content-length", String(record.size));
  headers.set(
    "content-disposition",
    contentDisposition(record.filename, isPreviewable(record.contentType)),
  );
  headers.set("cache-control", "private, max-age=3600");
  return new Response(object.body, { headers });
}

export async function removeAttachment({ context: { env, userId }, params }: ApiRequest<"id">) {
  const record = await deleteAttachmentRecord(env.DB, userId, params.id);
  if (!record) return Response.json({ error: "Not found" }, { status: 404 });
  await env.ATTACHMENTS.delete(record.objectKey);
  const note = await getNote(env.DB, userId, record.noteId);
  if (note) {
    await updateNote(env.DB, userId, record.noteId, {
      content: removeAttachmentMarkdown(note.content, record.id),
    });
  }
  return Response.json({ success: true });
}

async function signUploadToken(payload: UploadTokenPayload, secret: string): Promise<string> {
  const body = base64UrlEncode(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = await hmac(`${body}`, secret);
  return `${body}.${sig}`;
}

async function verifyUploadToken(
  token: string,
  secret: string,
): Promise<UploadTokenPayload | null> {
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = await hmac(body, secret);
  if (!timingSafeEqual(sig, expected)) return null;
  try {
    return JSON.parse(new TextDecoder().decode(base64UrlDecode(body))) as UploadTokenPayload;
  } catch {
    return null;
  }
}

async function hmac(value: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return base64UrlEncode(new Uint8Array(sig));
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlDecode(value: string): Uint8Array {
  const base64 = value
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .padEnd(Math.ceil(value.length / 4) * 4, "=");
  const binary = atob(base64);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let out = 0;
  for (let i = 0; i < a.length; i++) out |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return out === 0;
}

function isPreviewable(contentType: string): boolean {
  return (
    contentType.startsWith("image/") ||
    contentType === "application/pdf" ||
    contentType.startsWith("text/")
  );
}

function contentDisposition(filename: string, inline: boolean): string {
  const fallback = filename.replace(/[^a-zA-Z0-9._-]/g, "_");
  return `${inline ? "inline" : "attachment"}; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

function removeAttachmentMarkdown(content: string, id: string): string {
  const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return content
    .replace(
      new RegExp(`!?\\[[^\\]\\n]*\\]\\(\\/api\\/attachments\\/${escaped}\\/content\\)`, "g"),
      "",
    )
    .replace(/\n{3,}/g, "\n\n")
    .trimEnd();
}
