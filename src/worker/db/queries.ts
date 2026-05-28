import { and, eq, isNull, isNotNull, like, lt, or, sql, asc, desc, inArray } from "drizzle-orm";
import { makeDb } from "./client";
import { notes, noteOps, noteVersions, noteRefs, folderMetadata, attachments } from "./schema";
import { applyMarkdownOp, type MarkdownOp } from "../../shared/markdown-ops";
import type {
  Note,
  NoteMeta,
  DeletedNoteMeta,
  NoteVersionMeta,
  NoteVersion,
  FolderMetadata,
  FolderIconType,
  AttachmentMeta,
} from "../../shared/types";

// Re-export for consumers that import from queries
export type { NoteMeta, DeletedNoteMeta, NoteVersionMeta, NoteVersion };
export type NoteRow = Note;

// --- Stats / parsing helpers (pure) ---

const TAG_RE = /^#([a-zA-Z0-9_-]+)$/;

function isTagZoneLine(line: string): boolean {
  const tokens = line.trim().split(/\s+/);
  if (tokens.length === 0 || (tokens.length === 1 && tokens[0] === "")) return false;
  return tokens.every((t) => TAG_RE.test(t));
}

function computeTags(content: string): string[] {
  const lines = content.split("\n");
  let headingFound = false;
  let foundFirstTag = false;
  const tags: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!headingFound) {
      if (/^#{1,6}\s+/.test(trimmed)) headingFound = true;
      continue;
    }
    if (trimmed.length === 0) {
      if (foundFirstTag) break;
      continue;
    }
    if (isTagZoneLine(trimmed)) {
      foundFirstTag = true;
      for (const t of trimmed.split(/\s+/)) {
        const match = t.match(TAG_RE);
        if (match) tags.push(match[1].toLowerCase());
      }
      continue;
    }
    break;
  }
  return [...new Set(tags)];
}

function extractTitle(content: string): string {
  const headingMatch = content.match(/^#{1,6}\s+(.+)$/m);
  if (headingMatch) return headingMatch[1].trim();
  const firstLine = content.split("\n").find((line) => line.trim().length > 0);
  if (firstLine) return firstLine.trim().slice(0, 100);
  return "Untitled";
}

function extractPreview(content: string): string {
  const lines = content.split("\n");
  let afterHeading = false;
  let pastTagZone = false;
  const parts: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!afterHeading) {
      if (/^#{1,6}\s+/.test(trimmed)) afterHeading = true;
      continue;
    }
    if (!pastTagZone) {
      if (isTagZoneLine(trimmed)) continue;
      pastTagZone = true;
    }
    if (trimmed.length === 0) continue;
    const clean = trimmed
      .replace(/^#{1,6}\s+/, "")
      .replace(/^[-*+]\s+(\[.\]\s+)?/, "")
      .replace(/^\d+\.\s+/, "")
      .replace(/\*\*(.+?)\*\*/g, "$1")
      .replace(/\*(.+?)\*/g, "$1")
      .replace(/`(.+?)`/g, "$1")
      .replace(/~~(.+?)~~/g, "$1");
    parts.push(clean);
    if (parts.join(" ").length >= 120) break;
  }
  return parts.join(" ").slice(0, 120);
}

function computeStats(content: string) {
  const title = extractTitle(content);
  const preview = extractPreview(content);
  const wordCount = content.trim().split(/\s+/).filter(Boolean).length;
  const taskDone = (content.match(/- \[x\]/gi) || []).length;
  const taskUndone = (content.match(/- \[ \]/g) || []).length;
  const tags = computeTags(content);
  return { title, preview, wordCount, taskDone, taskTotal: taskDone + taskUndone, tags };
}

// --- Row → wire shape mappers ---
// Drizzle returns column names as the JS field names from the schema
// (camelCase). The wire types we ship to the client (NoteMeta etc.) use
// snake_case to match the existing JSON contract on the API.

// Date columns are returned as JS Date by Drizzle. The wire format is ISO
// strings; convert at the boundary so the JSON contract stays stable.
const iso = (d: Date | null | undefined): string | null => (d == null ? null : d.toISOString());

function mapMeta(row: typeof notes.$inferSelect): NoteMeta {
  return {
    id: row.id,
    title: row.title,
    preview: row.preview,
    word_count: row.wordCount,
    task_done: row.taskDone,
    task_total: row.taskTotal,
    tags: row.tags,
    pinned: row.pinned,
    folder: row.folder,
    created_at: iso(row.createdAt)!,
    updated_at: iso(row.updatedAt)!,
  };
}

function mapNote(row: typeof notes.$inferSelect): Note {
  return {
    id: row.id,
    user_id: row.userId,
    title: row.title,
    content: row.content,
    preview: row.preview,
    word_count: row.wordCount,
    task_done: row.taskDone,
    task_total: row.taskTotal,
    tags: row.tags,
    revision: row.revision,
    pinned: row.pinned,
    folder: row.folder,
    deleted_at: iso(row.deletedAt),
    created_at: iso(row.createdAt)!,
    updated_at: iso(row.updatedAt)!,
  };
}

function mapVersionMeta(row: typeof noteVersions.$inferSelect): NoteVersionMeta {
  return {
    id: row.id,
    note_id: row.noteId,
    title: row.title,
    preview: row.preview,
    word_count: row.wordCount,
    created_at: iso(row.createdAt)!,
  };
}

function mapVersion(row: typeof noteVersions.$inferSelect): NoteVersion {
  return {
    id: row.id,
    note_id: row.noteId,
    user_id: row.userId,
    content: row.content,
    title: row.title,
    preview: row.preview,
    word_count: row.wordCount,
    created_at: iso(row.createdAt)!,
  };
}

function attachmentUrl(id: string) {
  return `/api/attachments/${id}/content`;
}

function mapAttachment(row: typeof attachments.$inferSelect): AttachmentMeta {
  return {
    id: row.id,
    note_id: row.noteId,
    filename: row.filename,
    content_type: row.contentType,
    size: row.size,
    created_at: iso(row.createdAt)!,
    url: attachmentUrl(row.id),
  };
}

// --- Notes ---

export async function listNotes(
  d1: D1Database,
  userId: string,
  query?: string,
): Promise<NoteMeta[]> {
  const db = makeDb(d1);
  let where = and(eq(notes.userId, userId), isNull(notes.deletedAt));
  if (query && query.trim()) {
    const pattern = `%${query.trim().replace(/%/g, "\\%").replace(/_/g, "\\_")}%`;
    where = and(where, or(like(notes.title, pattern), like(notes.content, pattern)));
  }
  const rows = await db
    .select()
    .from(notes)
    .where(where)
    .orderBy(desc(notes.pinned), desc(notes.updatedAt));
  return rows.map(mapMeta);
}

export async function getNote(
  d1: D1Database,
  userId: string,
  noteId: string,
): Promise<NoteRow | null> {
  const db = makeDb(d1);
  const [row] = await db
    .select()
    .from(notes)
    .where(and(eq(notes.id, noteId), eq(notes.userId, userId), isNull(notes.deletedAt)))
    .limit(1);
  return row ? mapNote(row) : null;
}

export async function createNote(
  d1: D1Database,
  userId: string,
  title?: string,
  content?: string,
): Promise<NoteRow> {
  const db = makeDb(d1);
  const id = crypto.randomUUID().replace(/-/g, "");
  const c = content || "";
  const stats = computeStats(c);
  const t = title || stats.title;

  await db.insert(notes).values({
    id,
    userId,
    title: t,
    content: c,
    preview: stats.preview,
    wordCount: stats.wordCount,
    taskDone: stats.taskDone,
    taskTotal: stats.taskTotal,
    tags: JSON.stringify(stats.tags),
    revision: 0,
  });

  if (c) await replaceNoteRefs(d1, userId, id, c);

  return (await getNote(d1, userId, id))!;
}

export async function updateNote(
  d1: D1Database,
  userId: string,
  noteId: string,
  updates: { title?: string; content?: string },
): Promise<NoteRow | null> {
  const existing = await getNote(d1, userId, noteId);
  if (!existing) return null;

  const content = updates.content ?? existing.content;
  const stats = computeStats(content);
  const title = updates.title ?? stats.title;

  const db = makeDb(d1);
  await db
    .update(notes)
    .set({
      title,
      content,
      preview: stats.preview,
      wordCount: stats.wordCount,
      taskDone: stats.taskDone,
      taskTotal: stats.taskTotal,
      tags: JSON.stringify(stats.tags),
      revision: existing.revision + 1,
      updatedAt: new Date(),
    })
    .where(and(eq(notes.id, noteId), eq(notes.userId, userId)));

  if (existing.content.trim().length > 0) {
    await createVersionSnapshot(d1, userId, noteId, existing);
  }

  await replaceNoteRefs(d1, userId, noteId, content);

  return getNote(d1, userId, noteId);
}

export interface StoredMarkdownOp {
  id: string;
  note_id: string;
  revision: number;
  client_id: string;
  client_seq: number;
  op: MarkdownOp;
  created_at: string;
}

export type ApplyNoteOpsResult =
  | { ok: true; note: NoteRow; applied: number }
  | { ok: false; reason: "not_found" }
  | { ok: false; reason: "conflict"; note: NoteRow; ops: StoredMarkdownOp[] };

export async function applyNoteOps(
  d1: D1Database,
  userId: string,
  noteId: string,
  input: { clientId: string; clientSeq: number; baseRevision: number; ops: MarkdownOp[] },
): Promise<ApplyNoteOpsResult> {
  const existing = await getNote(d1, userId, noteId);
  if (!existing) return { ok: false, reason: "not_found" };

  const db = makeDb(d1);
  const [duplicate] = await db
    .select()
    .from(noteOps)
    .where(
      and(
        eq(noteOps.userId, userId),
        eq(noteOps.noteId, noteId),
        eq(noteOps.clientId, input.clientId),
        eq(noteOps.clientSeq, input.clientSeq),
      ),
    )
    .limit(1);
  if (duplicate) return { ok: true, note: existing, applied: 0 };

  if (existing.revision !== input.baseRevision) {
    return {
      ok: false,
      reason: "conflict",
      note: existing,
      ops: await listMarkdownOpsAfter(d1, userId, noteId, input.baseRevision),
    };
  }

  let content = existing.content;
  const rows: (typeof noteOps.$inferInsert)[] = [];
  for (let i = 0; i < input.ops.length; i++) {
    const op = input.ops[i];
    content = applyMarkdownOp(content, op);
    rows.push({
      id: crypto.randomUUID().replace(/-/g, ""),
      noteId,
      userId,
      revision: existing.revision + i + 1,
      clientId: input.clientId,
      clientSeq: input.clientSeq + i,
      opJson: JSON.stringify(op),
    });
  }

  const stats = computeStats(content);
  const nextRevision = existing.revision + input.ops.length;
  const updateResult = await d1
    .prepare(
      `UPDATE notes
       SET title = ?, content = ?, preview = ?, word_count = ?, task_done = ?, task_total = ?, tags = ?, revision = ?, updated_at = ?
       WHERE id = ? AND user_id = ? AND revision = ?`,
    )
    .bind(
      stats.title,
      content,
      stats.preview,
      stats.wordCount,
      stats.taskDone,
      stats.taskTotal,
      JSON.stringify(stats.tags),
      nextRevision,
      Date.now(),
      noteId,
      userId,
      input.baseRevision,
    )
    .run();

  if (updateResult.meta.changes === 0) {
    const latest = await getNote(d1, userId, noteId);
    if (!latest) return { ok: false, reason: "not_found" };
    return {
      ok: false,
      reason: "conflict",
      note: latest,
      ops: await listMarkdownOpsAfter(d1, userId, noteId, input.baseRevision),
    };
  }

  if (rows.length > 0) await db.insert(noteOps).values(rows);

  if (existing.content.trim().length > 0) {
    await createVersionSnapshot(d1, userId, noteId, existing);
  }
  await replaceNoteRefs(d1, userId, noteId, content);

  return { ok: true, note: (await getNote(d1, userId, noteId))!, applied: input.ops.length };
}

export async function listMarkdownOpsAfter(
  d1: D1Database,
  userId: string,
  noteId: string,
  revision: number,
): Promise<StoredMarkdownOp[]> {
  const db = makeDb(d1);
  const rows = await db
    .select()
    .from(noteOps)
    .where(
      and(
        eq(noteOps.userId, userId),
        eq(noteOps.noteId, noteId),
        sql`${noteOps.revision} > ${revision}`,
      ),
    )
    .orderBy(asc(noteOps.revision));
  return rows.map((row) => ({
    id: row.id,
    note_id: row.noteId,
    revision: row.revision,
    client_id: row.clientId,
    client_seq: row.clientSeq,
    op: JSON.parse(row.opJson) as MarkdownOp,
    created_at: iso(row.createdAt)!,
  }));
}

// --- Attachments ---

const ATTACHMENT_RE = /\]\(\/api\/attachments\/([a-f0-9-]+)\/content\)/g;

export function extractAttachmentIds(content: string): string[] {
  const ids = new Set<string>();
  for (const match of content.matchAll(ATTACHMENT_RE)) {
    ids.add(match[1]);
  }
  return [...ids];
}

export async function createAttachment(
  d1: D1Database,
  userId: string,
  noteId: string,
  meta: { id: string; objectKey: string; filename: string; contentType: string; size: number },
): Promise<AttachmentMeta> {
  const db = makeDb(d1);
  await db.insert(attachments).values({
    id: meta.id,
    userId,
    noteId,
    objectKey: meta.objectKey,
    filename: meta.filename,
    contentType: meta.contentType,
    size: meta.size,
  });
  const attachment = await getAttachment(d1, userId, meta.id);
  if (!attachment) throw new Error("Failed to create attachment");
  return attachment;
}

export async function listAttachments(
  d1: D1Database,
  userId: string,
  noteId: string,
): Promise<AttachmentMeta[]> {
  const db = makeDb(d1);
  const rows = await db
    .select()
    .from(attachments)
    .where(and(eq(attachments.userId, userId), eq(attachments.noteId, noteId)))
    .orderBy(desc(attachments.createdAt));
  return rows.map(mapAttachment);
}

export async function getAttachment(
  d1: D1Database,
  userId: string,
  attachmentId: string,
): Promise<AttachmentMeta | null> {
  const db = makeDb(d1);
  const [row] = await db
    .select()
    .from(attachments)
    .where(and(eq(attachments.id, attachmentId), eq(attachments.userId, userId)))
    .limit(1);
  return row ? mapAttachment(row) : null;
}

export async function getAttachmentRecord(
  d1: D1Database,
  userId: string,
  attachmentId: string,
): Promise<typeof attachments.$inferSelect | null> {
  const db = makeDb(d1);
  const [row] = await db
    .select()
    .from(attachments)
    .where(and(eq(attachments.id, attachmentId), eq(attachments.userId, userId)))
    .limit(1);
  return row ?? null;
}

export async function listAttachmentRecordsForNote(
  d1: D1Database,
  userId: string,
  noteId: string,
): Promise<(typeof attachments.$inferSelect)[]> {
  const db = makeDb(d1);
  return db
    .select()
    .from(attachments)
    .where(and(eq(attachments.userId, userId), eq(attachments.noteId, noteId)));
}

export async function deleteAttachmentRecord(
  d1: D1Database,
  userId: string,
  attachmentId: string,
): Promise<typeof attachments.$inferSelect | null> {
  const record = await getAttachmentRecord(d1, userId, attachmentId);
  if (!record) return null;
  const db = makeDb(d1);
  await db
    .delete(attachments)
    .where(and(eq(attachments.id, attachmentId), eq(attachments.userId, userId)));
  return record;
}

export async function deleteUnreferencedAttachments(
  d1: D1Database,
  userId: string,
  noteId: string,
  content: string,
): Promise<(typeof attachments.$inferSelect)[]> {
  const referenced = new Set(extractAttachmentIds(content));
  const records = await listAttachmentRecordsForNote(d1, userId, noteId);
  const unreferenced = records.filter((record) => !referenced.has(record.id));
  if (unreferenced.length === 0) return [];
  const db = makeDb(d1);
  await db.delete(attachments).where(
    inArray(
      attachments.id,
      unreferenced.map((record) => record.id),
    ),
  );
  return unreferenced;
}

// --- Wiki-link refs ---

const WIKI_LINK_RE = /\[\[([a-f0-9]+)\|[^\]\n]*\]\]/g;

export function extractRefIds(content: string): string[] {
  const set = new Set<string>();
  for (const m of content.matchAll(WIKI_LINK_RE)) {
    set.add(m[1]);
  }
  return [...set];
}

export async function replaceNoteRefs(
  d1: D1Database,
  userId: string,
  noteId: string,
  content: string,
): Promise<void> {
  const db = makeDb(d1);
  await db.delete(noteRefs).where(eq(noteRefs.noteId, noteId));
  const ids = extractRefIds(content).filter((id) => id !== noteId); // ignore self-references
  if (ids.length === 0) return;
  await db.insert(noteRefs).values(ids.map((refId) => ({ noteId, refId, userId })));
}

export interface BacklinkMeta {
  id: string;
  title: string;
  preview: string;
  updated_at: string;
}

export async function listBacklinks(
  d1: D1Database,
  userId: string,
  targetId: string,
): Promise<BacklinkMeta[]> {
  const db = makeDb(d1);
  const rows = await db
    .select({
      id: notes.id,
      title: notes.title,
      preview: notes.preview,
      updatedAt: notes.updatedAt,
    })
    .from(noteRefs)
    .innerJoin(notes, eq(noteRefs.noteId, notes.id))
    .where(
      and(
        eq(noteRefs.refId, targetId),
        eq(noteRefs.userId, userId),
        eq(notes.userId, userId),
        isNull(notes.deletedAt),
      ),
    )
    .orderBy(desc(notes.updatedAt));
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    preview: r.preview,
    updated_at: (r.updatedAt as Date).toISOString(),
  }));
}

export async function deleteNote(d1: D1Database, userId: string, noteId: string): Promise<boolean> {
  const db = makeDb(d1);
  const result = await db
    .update(notes)
    .set({ deletedAt: new Date() })
    .where(and(eq(notes.id, noteId), eq(notes.userId, userId), isNull(notes.deletedAt)));
  return (result.meta?.changes ?? 0) > 0;
}

export async function restoreNote(
  d1: D1Database,
  userId: string,
  noteId: string,
): Promise<boolean> {
  const db = makeDb(d1);
  const result = await db
    .update(notes)
    .set({ deletedAt: null })
    .where(and(eq(notes.id, noteId), eq(notes.userId, userId), isNotNull(notes.deletedAt)));
  return (result.meta?.changes ?? 0) > 0;
}

export async function listDeletedNotes(d1: D1Database, userId: string): Promise<DeletedNoteMeta[]> {
  const db = makeDb(d1);
  const rows = await db
    .select({
      id: notes.id,
      title: notes.title,
      deletedAt: notes.deletedAt,
      createdAt: notes.createdAt,
    })
    .from(notes)
    .where(and(eq(notes.userId, userId), isNotNull(notes.deletedAt)))
    .orderBy(desc(notes.deletedAt));
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    deleted_at: iso(r.deletedAt)!,
    created_at: iso(r.createdAt)!,
  }));
}

export async function permanentlyDeleteNote(
  d1: D1Database,
  userId: string,
  noteId: string,
): Promise<boolean> {
  const db = makeDb(d1);
  await db
    .delete(noteVersions)
    .where(and(eq(noteVersions.noteId, noteId), eq(noteVersions.userId, userId)));
  // Drop both outbound refs (this note → others) and incoming refs
  // (others → this note). Incoming refs from still-living notes naturally
  // re-populate next time those notes are saved.
  await db
    .delete(noteRefs)
    .where(
      and(eq(noteRefs.userId, userId), or(eq(noteRefs.noteId, noteId), eq(noteRefs.refId, noteId))),
    );
  await db
    .delete(attachments)
    .where(and(eq(attachments.noteId, noteId), eq(attachments.userId, userId)));
  const result = await db.delete(notes).where(and(eq(notes.id, noteId), eq(notes.userId, userId)));
  return (result.meta?.changes ?? 0) > 0;
}

export async function purgeOldDeletedNotes(
  d1: D1Database,
  userId: string,
  daysOld = 30,
): Promise<number> {
  const db = makeDb(d1);
  const result = await db
    .delete(notes)
    .where(
      and(
        eq(notes.userId, userId),
        isNotNull(notes.deletedAt),
        lt(notes.deletedAt, new Date(Date.now() - daysOld * 24 * 60 * 60 * 1000)),
      ),
    );
  return result.meta?.changes ?? 0;
}

export async function togglePinNote(
  d1: D1Database,
  userId: string,
  noteId: string,
  pinned: boolean,
): Promise<NoteMeta | null> {
  const db = makeDb(d1);
  const [row] = await db
    .update(notes)
    .set({ pinned: pinned ? 1 : 0 })
    .where(and(eq(notes.id, noteId), eq(notes.userId, userId), isNull(notes.deletedAt)))
    .returning();
  return row ? mapMeta(row) : null;
}

// --- Folders ---

export async function moveToFolder(
  d1: D1Database,
  userId: string,
  noteId: string,
  folder: string | null,
): Promise<NoteMeta | null> {
  const db = makeDb(d1);
  const [row] = await db
    .update(notes)
    .set({ folder })
    .where(and(eq(notes.id, noteId), eq(notes.userId, userId), isNull(notes.deletedAt)))
    .returning();
  return row ? mapMeta(row) : null;
}

export async function renameFolder(
  d1: D1Database,
  userId: string,
  oldPath: string,
  newPath: string,
): Promise<number> {
  const db = makeDb(d1);
  const exact = await db
    .update(notes)
    .set({ folder: newPath })
    .where(and(eq(notes.userId, userId), eq(notes.folder, oldPath), isNull(notes.deletedAt)));
  const children = await db
    .update(notes)
    .set({ folder: sql`${newPath} || substr(${notes.folder}, ${oldPath.length + 1})` })
    .where(
      and(eq(notes.userId, userId), like(notes.folder, oldPath + "/%"), isNull(notes.deletedAt)),
    );

  await db
    .update(folderMetadata)
    .set({ path: newPath, updatedAt: new Date() })
    .where(and(eq(folderMetadata.userId, userId), eq(folderMetadata.path, oldPath)));
  await db
    .update(folderMetadata)
    .set({
      path: sql`${newPath} || substr(${folderMetadata.path}, ${oldPath.length + 1})`,
      updatedAt: new Date(),
    })
    .where(and(eq(folderMetadata.userId, userId), like(folderMetadata.path, oldPath + "/%")));

  return (exact.meta?.changes ?? 0) + (children.meta?.changes ?? 0);
}

export async function listFolderMetadata(
  d1: D1Database,
  userId: string,
): Promise<FolderMetadata[]> {
  const db = makeDb(d1);
  const rows = await db
    .select()
    .from(folderMetadata)
    .where(eq(folderMetadata.userId, userId))
    .orderBy(asc(folderMetadata.path));
  return rows.map((row) => ({
    path: row.path,
    icon_type: row.iconType,
    icon_value: row.iconValue,
  }));
}

export async function setFolderIcon(
  d1: D1Database,
  userId: string,
  path: string,
  iconType: FolderIconType,
  iconValue: string,
): Promise<void> {
  const db = makeDb(d1);
  await db
    .insert(folderMetadata)
    .values({ userId, path, iconType, iconValue, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: [folderMetadata.userId, folderMetadata.path],
      set: { iconType, iconValue, updatedAt: new Date() },
    });
}

export async function clearFolderIcon(d1: D1Database, userId: string, path: string): Promise<void> {
  const db = makeDb(d1);
  await db
    .delete(folderMetadata)
    .where(and(eq(folderMetadata.userId, userId), eq(folderMetadata.path, path)));
}

// --- Version History ---

const VERSION_THROTTLE_MS = 5 * 60 * 1000;
const VERSION_MAX_AGE_DAYS = 30;
const VERSION_MAX_COUNT = 100;

async function createVersionSnapshot(
  d1: D1Database,
  userId: string,
  noteId: string,
  note: NoteRow,
): Promise<void> {
  const db = makeDb(d1);
  const [last] = await db
    .select({ createdAt: noteVersions.createdAt })
    .from(noteVersions)
    .where(and(eq(noteVersions.noteId, noteId), eq(noteVersions.userId, userId)))
    .orderBy(desc(noteVersions.createdAt))
    .limit(1);

  if (last) {
    const elapsed = Date.now() - last.createdAt.getTime();
    if (elapsed < VERSION_THROTTLE_MS) return;
  }

  const stats = computeStats(note.content);
  await db.insert(noteVersions).values({
    id: crypto.randomUUID().replace(/-/g, ""),
    noteId,
    userId,
    content: note.content,
    title: note.title,
    preview: stats.preview,
    wordCount: stats.wordCount,
  });
}

export async function listNoteVersions(
  d1: D1Database,
  userId: string,
  noteId: string,
): Promise<NoteVersionMeta[]> {
  const db = makeDb(d1);

  // Lazy cleanup: drop versions older than VERSION_MAX_AGE_DAYS
  await db
    .delete(noteVersions)
    .where(
      and(
        eq(noteVersions.noteId, noteId),
        eq(noteVersions.userId, userId),
        lt(
          noteVersions.createdAt,
          new Date(Date.now() - VERSION_MAX_AGE_DAYS * 24 * 60 * 60 * 1000),
        ),
      ),
    );

  // Trim to max count
  const [{ cnt }] = await db
    .select({ cnt: sql<number>`count(*)` })
    .from(noteVersions)
    .where(and(eq(noteVersions.noteId, noteId), eq(noteVersions.userId, userId)));

  if (cnt > VERSION_MAX_COUNT) {
    const excess = cnt - VERSION_MAX_COUNT;
    const oldest = await db
      .select({ id: noteVersions.id })
      .from(noteVersions)
      .where(and(eq(noteVersions.noteId, noteId), eq(noteVersions.userId, userId)))
      .orderBy(asc(noteVersions.createdAt))
      .limit(excess);
    if (oldest.length > 0) {
      await db.delete(noteVersions).where(
        inArray(
          noteVersions.id,
          oldest.map((r) => r.id),
        ),
      );
    }
  }

  const rows = await db
    .select()
    .from(noteVersions)
    .where(and(eq(noteVersions.noteId, noteId), eq(noteVersions.userId, userId)))
    .orderBy(desc(noteVersions.createdAt));
  return rows.map(mapVersionMeta);
}

export async function getNoteVersion(
  d1: D1Database,
  userId: string,
  noteId: string,
  versionId: string,
): Promise<NoteVersion | null> {
  const db = makeDb(d1);
  const [row] = await db
    .select()
    .from(noteVersions)
    .where(
      and(
        eq(noteVersions.id, versionId),
        eq(noteVersions.noteId, noteId),
        eq(noteVersions.userId, userId),
      ),
    )
    .limit(1);
  return row ? mapVersion(row) : null;
}
