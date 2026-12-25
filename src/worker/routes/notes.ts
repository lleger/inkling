import { Hono } from "hono";
import { z } from "zod";
import { zValidator } from "@hono/zod-validator";
import type { Env } from "../types";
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

type AuthVars = { userId: string; userEmail: string };

export const notesRoutes = new Hono<{ Bindings: Env; Variables: AuthVars }>();

const noteBodySchema = z.object({
  title: z.string().optional(),
  content: z.string().optional(),
});

const markdownOpSchema = z.object({
  start: z.number().int().nonnegative(),
  deleteCount: z.number().int().nonnegative(),
  insert: z.string(),
});

const noteOpsBodySchema = z.object({
  clientId: z.string().min(1).max(160),
  clientSeq: z.number().int().nonnegative(),
  baseRevision: z.number().int().nonnegative(),
  ops: z.array(markdownOpSchema).min(1).max(100),
});

const pinSchema = z.object({
  pinned: z.boolean(),
});

const folderSchema = z.object({
  folder: z.string().nullable(),
});

notesRoutes.get("/", async (c) => {
  const q = c.req.query("q");
  const notes = await listNotes(c.env.DB, c.get("userId"), q);
  return c.json({ notes });
});

notesRoutes.post(
  "/",
  zValidator("json", noteBodySchema.extend({ folder: z.string().optional() })),
  async (c) => {
    const body = c.req.valid("json");
    const note = await createNote(c.env.DB, c.get("userId"), body.title, body.content, body.folder);
    return c.json({ note }, 201);
  },
);

// Trash list — must be before /:id to avoid matching "trash" as an id
notesRoutes.get("/trash/list", async (c) => {
  await purgeOldDeletedNotes(c.env.DB, c.get("userId"));
  const notes = await listDeletedNotes(c.env.DB, c.get("userId"));
  return c.json({ notes });
});

notesRoutes.get("/:id", async (c) => {
  const note = await getNote(c.env.DB, c.get("userId"), c.req.param("id"));
  if (!note) return c.json({ error: "Not found" }, 404);
  return c.json({ note });
});

notesRoutes.put("/:id", zValidator("json", noteBodySchema), async (c) => {
  const body = c.req.valid("json");
  const note = await updateNote(c.env.DB, c.get("userId"), c.req.param("id"), body);
  if (!note) return c.json({ error: "Not found" }, 404);
  if (body.content !== undefined) {
    const removed = await deleteUnreferencedAttachments(
      c.env.DB,
      c.get("userId"),
      c.req.param("id"),
      body.content,
    );
    await Promise.all(removed.map((record) => c.env.ATTACHMENTS.delete(record.objectKey)));
  }
  return c.json({ note });
});

notesRoutes.post("/:id/ops", zValidator("json", noteOpsBodySchema), async (c) => {
  const body = c.req.valid("json");
  let result: Awaited<ReturnType<typeof applyNoteOps>>;
  try {
    result = await applyNoteOps(c.env.DB, c.get("userId"), c.req.param("id"), body);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Invalid markdown op")) {
      return c.json({ error: error.message }, 400);
    }
    throw error;
  }
  if (!result.ok && result.reason === "not_found") return c.json({ error: "Not found" }, 404);
  if (!result.ok && result.reason === "conflict") {
    return c.json({ error: "Conflict", note: result.note, ops: result.ops }, 409);
  }

  const removed = await deleteUnreferencedAttachments(
    c.env.DB,
    c.get("userId"),
    c.req.param("id"),
    result.note.content,
  );
  await Promise.all(removed.map((record) => c.env.ATTACHMENTS.delete(record.objectKey)));
  return c.json({ note: result.note, applied: result.applied });
});

notesRoutes.delete("/:id", async (c) => {
  const deleted = await deleteNote(c.env.DB, c.get("userId"), c.req.param("id"));
  if (!deleted) return c.json({ error: "Not found" }, 404);
  return c.json({ success: true });
});

notesRoutes.put("/:id/pin", zValidator("json", pinSchema), async (c) => {
  const { pinned } = c.req.valid("json");
  const note = await togglePinNote(c.env.DB, c.get("userId"), c.req.param("id"), pinned);
  if (!note) return c.json({ error: "Not found" }, 404);
  return c.json({ note });
});

notesRoutes.put("/:id/folder", zValidator("json", folderSchema), async (c) => {
  const { folder } = c.req.valid("json");
  const note = await moveToFolder(c.env.DB, c.get("userId"), c.req.param("id"), folder);
  if (!note) return c.json({ error: "Not found" }, 404);
  return c.json({ note });
});

notesRoutes.post("/:id/restore", async (c) => {
  const restored = await restoreNote(c.env.DB, c.get("userId"), c.req.param("id"));
  if (!restored) return c.json({ error: "Not found" }, 404);
  return c.json({ success: true });
});

notesRoutes.delete("/:id/permanent", async (c) => {
  const attachments = await listAttachmentRecordsForNote(
    c.env.DB,
    c.get("userId"),
    c.req.param("id"),
  );
  const deleted = await permanentlyDeleteNote(c.env.DB, c.get("userId"), c.req.param("id"));
  if (!deleted) return c.json({ error: "Not found" }, 404);
  await Promise.all(attachments.map((record) => c.env.ATTACHMENTS.delete(record.objectKey)));
  return c.json({ success: true });
});

// Version history
notesRoutes.get("/:id/versions", async (c) => {
  const versions = await listNoteVersions(c.env.DB, c.get("userId"), c.req.param("id"));
  return c.json({ versions });
});

// Backlinks: notes that wiki-link to this one (excludes self + trashed).
notesRoutes.get("/:id/backlinks", async (c) => {
  const backlinks = await listBacklinks(c.env.DB, c.get("userId"), c.req.param("id"));
  return c.json({ backlinks });
});

notesRoutes.get("/:id/versions/:vid", async (c) => {
  const version = await getNoteVersion(
    c.env.DB,
    c.get("userId"),
    c.req.param("id"),
    c.req.param("vid"),
  );
  if (!version) return c.json({ error: "Not found" }, 404);
  return c.json({ version });
});

notesRoutes.post("/:id/versions/:vid/restore", async (c) => {
  const version = await getNoteVersion(
    c.env.DB,
    c.get("userId"),
    c.req.param("id"),
    c.req.param("vid"),
  );
  if (!version) return c.json({ error: "Version not found" }, 404);
  const note = await updateNote(c.env.DB, c.get("userId"), c.req.param("id"), {
    content: version.content,
  });
  if (!note) return c.json({ error: "Note not found" }, 404);
  return c.json({ note });
});
