import { type ApiRequest, parseJson } from "../http";
import {
  createNoteSchema,
  noteBodySchema,
  noteOpsBodySchema,
  pinSchema,
  folderSchema,
} from "../../shared/payloads";
import {
  listNotes,
  getNote,
  createNote,
  updateNote,
  deleteNote,
  restoreNote,
  listDeletedNotes,
  permanentlyDeleteNote,
  purgeOldDeletedNotes,
  togglePinNote,
  moveToFolder,
  listNoteVersions,
  getNoteVersion,
  listBacklinks,
  deleteUnreferencedAttachments,
  listAttachmentRecordsForNote,
  applyNoteOps,
} from "../db/queries";

export async function listUserNotes({ request, context: { env, userId } }: ApiRequest) {
  const q = new URL(request.url).searchParams.get("q") ?? undefined;
  const notes = await listNotes(env.DB, userId, q);
  return Response.json({ notes });
}

export async function createUserNote({ request, context: { env, userId } }: ApiRequest) {
  const body = await parseJson(request, createNoteSchema);
  if (body instanceof Response) return body;

  const note = await createNote(env.DB, userId, body.title, body.content, body.folder);
  return Response.json({ note }, { status: 201 });
}

export async function listTrash({ context: { env, userId } }: ApiRequest) {
  await purgeOldDeletedNotes(env.DB, userId);
  const notes = await listDeletedNotes(env.DB, userId);
  return Response.json({ notes });
}

export async function readNote({ context: { env, userId }, params }: ApiRequest<"id">) {
  const note = await getNote(env.DB, userId, params.id);
  if (!note) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json({ note });
}

export async function editNote({ request, context: { env, userId }, params }: ApiRequest<"id">) {
  const body = await parseJson(request, noteBodySchema);
  if (body instanceof Response) return body;

  const note = await updateNote(env.DB, userId, params.id, body);
  if (!note) return Response.json({ error: "Not found" }, { status: 404 });
  if (body.content !== undefined) {
    const removed = await deleteUnreferencedAttachments(env.DB, userId, params.id, body.content);
    await Promise.all(removed.map((record) => env.ATTACHMENTS.delete(record.objectKey)));
  }
  return Response.json({ note });
}

export async function submitNoteOps({
  request,
  context: { env, userId },
  params,
}: ApiRequest<"id">) {
  const body = await parseJson(request, noteOpsBodySchema);
  if (body instanceof Response) return body;

  let result: Awaited<ReturnType<typeof applyNoteOps>>;
  try {
    result = await applyNoteOps(env.DB, userId, params.id, body);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Invalid markdown op")) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    throw error;
  }
  if (!result.ok && result.reason === "not_found")
    return Response.json({ error: "Not found" }, { status: 404 });
  if (!result.ok && result.reason === "conflict") {
    return Response.json(
      { error: "Conflict", note: result.note, ops: result.ops },
      { status: 409 },
    );
  }

  const removed = await deleteUnreferencedAttachments(
    env.DB,
    userId,
    params.id,
    result.note.content,
  );
  await Promise.all(removed.map((record) => env.ATTACHMENTS.delete(record.objectKey)));
  return Response.json({ note: result.note, applied: result.applied });
}

export async function trashNote({ context: { env, userId }, params }: ApiRequest<"id">) {
  const deleted = await deleteNote(env.DB, userId, params.id);
  if (!deleted) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json({ success: true });
}

export async function pinNote({ request, context: { env, userId }, params }: ApiRequest<"id">) {
  const body = await parseJson(request, pinSchema);
  if (body instanceof Response) return body;
  const { pinned } = body;
  const note = await togglePinNote(env.DB, userId, params.id, pinned);
  if (!note) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json({ note });
}

export async function moveNote({ request, context: { env, userId }, params }: ApiRequest<"id">) {
  const body = await parseJson(request, folderSchema);
  if (body instanceof Response) return body;
  const { folder } = body;
  const note = await moveToFolder(env.DB, userId, params.id, folder);
  if (!note) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json({ note });
}

export async function restoreUserNote({ context: { env, userId }, params }: ApiRequest<"id">) {
  const restored = await restoreNote(env.DB, userId, params.id);
  if (!restored) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json({ success: true });
}

export async function removeNote({ context: { env, userId }, params }: ApiRequest<"id">) {
  const attachments = await listAttachmentRecordsForNote(env.DB, userId, params.id);
  const deleted = await permanentlyDeleteNote(env.DB, userId, params.id);
  if (!deleted) return Response.json({ error: "Not found" }, { status: 404 });
  await Promise.all(attachments.map((record) => env.ATTACHMENTS.delete(record.objectKey)));
  return Response.json({ success: true });
}

// Version history
export async function listVersions({ context: { env, userId }, params }: ApiRequest<"id">) {
  const versions = await listNoteVersions(env.DB, userId, params.id);
  return Response.json({ versions });
}

// Backlinks: notes that wiki-link to this one (excludes self + trashed).
export async function getBacklinks({ context: { env, userId }, params }: ApiRequest<"id">) {
  const backlinks = await listBacklinks(env.DB, userId, params.id);
  return Response.json({ backlinks });
}

export async function readVersion({ context: { env, userId }, params }: ApiRequest<"id" | "vid">) {
  const version = await getNoteVersion(env.DB, userId, params.id, params.vid);
  if (!version) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json({ version });
}

export async function restoreVersion({
  context: { env, userId },
  params,
}: ApiRequest<"id" | "vid">) {
  const version = await getNoteVersion(env.DB, userId, params.id, params.vid);
  if (!version) return Response.json({ error: "Version not found" }, { status: 404 });
  const note = await updateNote(env.DB, userId, params.id, {
    content: version.content,
  });
  if (!note) return Response.json({ error: "Note not found" }, { status: 404 });
  return Response.json({ note });
}
