// @vitest-environment node
import { describe, it, expect, beforeEach, beforeAll, vi } from "vitest";
import { testRequest } from "./test-request";
import { applyNoteOps, createNote as createStoredNote, getNote } from "./db/queries";
import { createTestD1 } from "./db/test-d1";

// In-memory D1-compatible database backed by better-sqlite3. Drizzle queries
// run unmodified through it; the surface implements just enough of D1 for
// our routes and Drizzle's d1 driver.
const SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS notes (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    user_id TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT 'Untitled',
    content TEXT NOT NULL DEFAULT '',
    preview TEXT NOT NULL DEFAULT '',
    word_count INTEGER NOT NULL DEFAULT 0,
    task_done INTEGER NOT NULL DEFAULT 0,
    task_total INTEGER NOT NULL DEFAULT 0,
    tags TEXT NOT NULL DEFAULT '[]',
    revision INTEGER NOT NULL DEFAULT 0,
    pinned INTEGER NOT NULL DEFAULT 0,
    folder TEXT DEFAULT NULL,
    deleted_at INTEGER DEFAULT NULL,
    created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
    updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
  );
  CREATE TABLE IF NOT EXISTS note_ops (
    id TEXT PRIMARY KEY NOT NULL,
    note_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    revision INTEGER NOT NULL,
    client_id TEXT NOT NULL,
    client_seq INTEGER NOT NULL,
    op_json TEXT NOT NULL,
    created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_note_ops_client_seq
    ON note_ops(user_id, note_id, client_id, client_seq);
  CREATE TABLE IF NOT EXISTS note_versions (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    note_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    content TEXT NOT NULL,
    title TEXT NOT NULL,
    preview TEXT NOT NULL DEFAULT '',
    word_count INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
  );
  CREATE TABLE IF NOT EXISTS user_settings (
    user_id TEXT PRIMARY KEY,
    settings TEXT NOT NULL DEFAULT '{}'
  );
  CREATE TABLE IF NOT EXISTS folder_metadata (
    user_id TEXT NOT NULL,
    path TEXT NOT NULL,
    icon_type TEXT NOT NULL,
    icon_value TEXT NOT NULL,
    updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
    PRIMARY KEY (user_id, path)
  );
  CREATE TABLE IF NOT EXISTS note_refs (
    note_id TEXT NOT NULL,
    ref_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    PRIMARY KEY (note_id, ref_id)
  );
  CREATE TABLE IF NOT EXISTS attachments (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    user_id TEXT NOT NULL,
    note_id TEXT NOT NULL,
    object_key TEXT NOT NULL,
    filename TEXT NOT NULL,
    content_type TEXT NOT NULL,
    size INTEGER NOT NULL,
    created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
  );
`;

let db: D1Database;
let attachmentsBucket: R2Bucket;

beforeAll(async () => {
  db = createTestD1();
  attachmentsBucket = createMemoryR2Bucket();
  for (const stmt of SCHEMA_SQL.split(";")
    .map((s) => s.trim())
    .filter(Boolean)) {
    await db.prepare(stmt).run();
  }
});

// Tests bypass real session creation via TEST_AUTH_BYPASS=1 in env.
// Real auth (better-auth sessions) is exercised by acceptance tests.
const TEST_USER_ID = "test-user";

function createMemoryR2Bucket(): R2Bucket & { clear: () => void } {
  const objects = new Map<
    string,
    { body: Uint8Array; httpMetadata?: R2HTTPMetadata; customMetadata?: Record<string, string> }
  >();

  return {
    async put(key, value, options) {
      let body: Uint8Array;
      if (value instanceof ReadableStream) {
        body = new Uint8Array(await new Response(value).arrayBuffer());
      } else if (value instanceof Blob) {
        body = new Uint8Array(await value.arrayBuffer());
      } else if (typeof value === "string") {
        body = new TextEncoder().encode(value);
      } else if (value instanceof ArrayBuffer) {
        body = new Uint8Array(value);
      } else if (ArrayBuffer.isView(value)) {
        body = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
      } else {
        body = new Uint8Array();
      }
      objects.set(key, {
        body,
        httpMetadata: options?.httpMetadata as R2HTTPMetadata | undefined,
        customMetadata: options?.customMetadata,
      });
      return { key, size: body.byteLength, httpEtag: `"${key}"` } as R2Object;
    },
    async get(key) {
      const object = objects.get(key);
      if (!object) return null;
      return {
        key,
        size: object.body.byteLength,
        httpEtag: `"${key}"`,
        body: new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(object.body);
            controller.close();
          },
        }),
        writeHttpMetadata(target: Headers) {
          if (object.httpMetadata?.contentType)
            target.set("content-type", object.httpMetadata.contentType);
        },
      } as R2ObjectBody;
    },
    async head(key) {
      const object = objects.get(key);
      return object
        ? ({ key, size: object.body.byteLength, httpEtag: `"${key}"` } as R2Object)
        : null;
    },
    async delete(key) {
      for (const k of Array.isArray(key) ? key : [key]) objects.delete(k);
    },
    clear() {
      objects.clear();
    },
  } as R2Bucket & { clear: () => void };
}

function authHeaders() {
  return { "Content-Type": "application/json" };
}

describe("API", () => {
  beforeEach(async () => {
    // Reset data between tests; schema is created once in beforeAll
    await db.batch([
      db.prepare("DELETE FROM notes"),
      db.prepare("DELETE FROM note_ops"),
      db.prepare("DELETE FROM note_versions"),
      db.prepare("DELETE FROM user_settings"),
      db.prepare("DELETE FROM folder_metadata"),
      db.prepare("DELETE FROM note_refs"),
      db.prepare("DELETE FROM attachments"),
    ]);
    (attachmentsBucket as unknown as { clear: () => void }).clear();
  });

  const TEST_ENV = {
    DB: db,
    ATTACHMENTS: attachmentsBucket,
    BETTER_AUTH_SECRET: "test-secret-not-used-but-required",
    SIGNUP_MODE: "open",
    TEST_AUTH_BYPASS: "1",
  } as const;

  function req(path: string, init?: RequestInit) {
    return testRequest(path, init, { ...TEST_ENV, DB: db, ATTACHMENTS: attachmentsBucket });
  }

  describe("scanner probes", () => {
    it("returns uncached 404s for common bot paths", async () => {
      for (const path of ["/.env", "/wp-login.php", "/wp-includes/js.php", "/wordpress/"]) {
        const res = await req(path);
        expect(res.status).toBe(404);
        expect(res.headers.get("cache-control")).toBe("no-store");
      }
    });
  });

  describe("auth middleware", () => {
    it("returns 401 without a session and without TEST_AUTH_BYPASS", async () => {
      const env = { ...TEST_ENV, DB: db, TEST_AUTH_BYPASS: undefined };
      const res = await testRequest("/api/notes", {}, env);
      expect(res.status).toBe(401);
    });

    it("allows the test auth bypass when explicitly enabled", async () => {
      const res = await req("/api/notes");
      expect(res.status).toBe(200);
    });
  });

  describe("server routes", () => {
    it("returns a generic JSON error when the database fails", async () => {
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      try {
        const response = await testRequest("/api/notes", {}, { ...TEST_ENV, DB: createTestD1() });
        expect(response.status).toBe(500);
        expect(await response.json()).toEqual({ error: "Internal server error" });
      } finally {
        log.mockRestore();
      }
    });

    it("exposes health without a session", async () => {
      const response = await testRequest("/api/health", {}, {});
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ ok: true });
    });

    it("requires a session on nested routes before parsing inputs", async () => {
      for (const [method, path] of [
        ["GET", "/api/notes/n/versions/v"],
        ["POST", "/api/notes/n/ops"],
        ["PUT", "/api/folders/icon"],
        ["POST", "/api/security/step-up/totp"],
        ["GET", "/api/attachments/a/content"],
        ["PUT", "/api/attachments/uploads/token"],
        ["GET", "/api/user"],
        ["GET", "/api/og"],
      ]) {
        const response = await testRequest(
          path,
          { method },
          { ...TEST_ENV, DB: db, TEST_AUTH_BYPASS: undefined },
        );
        expect(response.status).toBe(401);
        expect(await response.json()).toEqual({ error: "Unauthorized" });
      }
    });

    it("resolves the user through the session middleware", async () => {
      const res = await req("/api/user");
      expect(await res.json()).toEqual({ sub: TEST_USER_ID, email: "test@local" });
    });

    it("keeps unrecognized API paths and unsupported methods out of the document shell", async () => {
      expect((await req("/api/does-not-exist")).status).toBe(404);
      const res = await req("/api/notes/n/ops", { method: "DELETE" });
      expect(res.status).toBe(405);
      expect(res.headers.get("allow")).toBe("POST");
    });

    it("requires step-up on the protected Better Auth endpoints", async () => {
      for (const path of [
        "passkey/generate-register-options",
        "passkey/delete-passkey",
        "passkey/verify-registration",
        "two-factor/disable",
      ]) {
        const response = await req("/api/auth/" + path, {
          method: "POST",
          headers: authHeaders(),
          body: "{}",
        });
        expect(response.status).toBe(401);
        expect(await response.text()).toBe("Unauthorized");
      }
    });

    it("rejects invalid payloads before writes", async () => {
      for (const [method, path, body] of [
        ["POST", "/api/notes", { content: 123 }],
        ["POST", "/api/notes/n/ops", { clientId: "abc", clientSeq: 0, baseRevision: 0, ops: [] }],
        ["PUT", "/api/notes/n/pin", { pinned: "false" }],
        ["PUT", "/api/folders/icon", { path: "  ", icon_type: null, icon_value: null }],
        ["POST", "/api/attachments/notes/n/upload-url", { filename: "file", size: 0 }],
        ["POST", "/api/security/change-email", { newEmail: "invalid" }],
      ] as const) {
        const res = await req(path, { method, headers: authHeaders(), body: JSON.stringify(body) });
        expect(res.status).toBe(400);
        expect(await res.json()).toMatchObject({ success: false });
      }
    });
  });

  describe("settings", () => {
    function save(body: string, type = "application/json") {
      return req("/api/settings", { method: "PUT", headers: { "Content-Type": type }, body });
    }

    it("round-trips settings per user, including custom daily templates", async () => {
      const settings = { accent: "teal", dailyNoteTemplate: "# {{date}}" };
      expect(await (await save(JSON.stringify(settings))).json()).toEqual({ settings });
      expect(await (await req("/api/settings")).json()).toEqual({ settings });
      const other = await req("/api/settings", { headers: { "X-Test-User-Id": "another-user" } });
      expect(await other.json()).toEqual({ settings: {} });
    });

    it("rejects malformed and invalid updates without overwriting a valid preference", async () => {
      await save('{"theme":"dark"}');
      expect((await save("{")).status).toBe(400);
      expect((await save('{"theme":"bad"}')).status).toBe(400);
      expect((await save("{}", "text/plain")).status).toBe(415);
      expect(await (await req("/api/settings")).json()).toEqual({ settings: { theme: "dark" } });
    });
  });

  describe("notes CRUD", () => {
    it("lists notes (empty)", async () => {
      const res = await req("/api/notes", { headers: authHeaders() });
      expect(res.status).toBe(200);
      const body = (await res.json()) as { notes: unknown[] };
      expect(body.notes).toEqual([]);
    });

    it("creates a scratch note in its folder in one request", async () => {
      const res = await req("/api/notes", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ content: "# Scratch\n\nIdea", folder: "Scratch" }),
      });
      expect(res.status).toBe(201);
      expect(await res.json()).toMatchObject({ note: { folder: "Scratch", title: "Scratch" } });
    });

    it("creates a note with computed stats", async () => {
      const res = await req("/api/notes", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ content: "# Hello\n\nThis is a test note." }),
      });
      expect(res.status).toBe(201);
      const body = (await res.json()) as { note: Record<string, unknown> };
      expect(body.note.title).toBe("Hello");
      expect(body.note.word_count).toBe(7);
      expect(body.note.preview).toBeTruthy();
    });

    it("gets a note by id", async () => {
      const createRes = await req("/api/notes", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ content: "hello" }),
      });
      const { note } = (await createRes.json()) as { note: { id: string } };

      const res = await req(`/api/notes/${note.id}`, { headers: authHeaders() });
      expect(res.status).toBe(200);
      const body = (await res.json()) as { note: { content: string } };
      expect(body.note.content).toBe("hello");
    });

    it("returns 404 for nonexistent note", async () => {
      const res = await req("/api/notes/nonexistent", { headers: authHeaders() });
      expect(res.status).toBe(404);
    });

    it("updates a note and recomputes stats", async () => {
      const createRes = await req("/api/notes", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ content: "old" }),
      });
      const { note } = (await createRes.json()) as { note: { id: string } };

      const res = await req(`/api/notes/${note.id}`, {
        method: "PUT",
        headers: authHeaders(),
        body: JSON.stringify({
          content: "# New Title\n\n- [ ] task one\n- [x] task two\n\nupdated content here",
        }),
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as { note: Record<string, unknown> };
      expect(body.note.title).toBe("New Title");
      expect(body.note.task_total).toBe(2);
      expect(body.note.task_done).toBe(1);
    });

    it("rolls back the log if updating the document fails", async () => {
      const note = await createStoredNote(db, "owner", undefined, "abc");
      await db.exec(
        "CREATE TRIGGER fail_save BEFORE UPDATE ON notes BEGIN SELECT RAISE(ABORT, 'failed update'); END",
      );
      try {
        await expect(
          applyNoteOps(db, "owner", note.id, {
            clientId: "a",
            clientSeq: 0,
            baseRevision: 0,
            ops: [{ start: 3, deleteCount: 0, insert: "d" }],
          }),
        ).rejects.toThrow("failed update");
        expect(await db.prepare("SELECT * FROM note_ops").first()).toBeNull();
        expect(await getNote(db, "owner", note.id)).toMatchObject({ revision: 0, content: "abc" });
      } finally {
        await db.exec("DROP TRIGGER fail_save");
      }
    });

    it("logs only the winning batch when two tabs save the same revision", async () => {
      const note = await createStoredNote(db, "owner");
      const results = await Promise.all(
        ["a", "b"].map((clientId) =>
          applyNoteOps(db, "owner", note.id, {
            clientId,
            clientSeq: 0,
            baseRevision: 0,
            ops: [
              { start: 0, deleteCount: 0, insert: clientId },
              { start: 1, deleteCount: 0, insert: "!" },
            ],
          }),
        ),
      );
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      const loser = results.find((r) => !r.ok);
      expect(loser).toMatchObject({
        reason: "conflict",
        note: { revision: 2 },
        ops: [
          { revision: 1, client_seq: 0 },
          { revision: 2, client_seq: 1 },
        ],
      });
      expect(await db.prepare("SELECT count(*) FROM note_ops").first("count(*)")).toBe(2);
    });

    it("applies markdown operations and increments revisions", async () => {
      const createRes = await req("/api/notes", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ content: "# Old\n\nbody" }),
      });
      const { note } = (await createRes.json()) as { note: { id: string; revision: number } };

      const res = await req(`/api/notes/${note.id}/ops`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          clientId: "client-a",
          clientSeq: 1,
          baseRevision: note.revision,
          ops: [{ start: 2, deleteCount: 3, insert: "New" }],
        }),
      });

      expect(res.status).toBe(200);
      const body = (await res.json()) as { note: Record<string, unknown>; applied: number };
      expect(body.applied).toBe(1);
      expect(body.note.content).toBe("# New\n\nbody");
      expect(body.note.title).toBe("New");
      expect(body.note.revision).toBe(1);
    });

    it("returns current note and ops for stale markdown operations", async () => {
      const createRes = await req("/api/notes", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ content: "abc" }),
      });
      const { note } = (await createRes.json()) as { note: { id: string } };

      await req(`/api/notes/${note.id}/ops`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          clientId: "client-a",
          clientSeq: 1,
          baseRevision: 0,
          ops: [{ start: 3, deleteCount: 0, insert: "d" }],
        }),
      });

      const staleRes = await req(`/api/notes/${note.id}/ops`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          clientId: "client-b",
          clientSeq: 1,
          baseRevision: 0,
          ops: [{ start: 0, deleteCount: 1, insert: "A" }],
        }),
      });

      expect(staleRes.status).toBe(409);
      const body = (await staleRes.json()) as {
        note: { content: string; revision: number };
        ops: unknown[];
      };
      expect(body.note.content).toBe("abcd");
      expect(body.note.revision).toBe(1);
      expect(body.ops).toHaveLength(1);
    });

    it("treats retried markdown operations as idempotent", async () => {
      const createRes = await req("/api/notes", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ content: "abc" }),
      });
      const { note } = (await createRes.json()) as { note: { id: string } };
      const payload = {
        clientId: "client-a",
        clientSeq: 1,
        baseRevision: 0,
        ops: [{ start: 3, deleteCount: 0, insert: "d" }],
      };

      await req(`/api/notes/${note.id}/ops`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify(payload),
      });
      const retryRes = await req(`/api/notes/${note.id}/ops`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify(payload),
      });

      expect(retryRes.status).toBe(200);
      const retryBody = (await retryRes.json()) as { note: { content: string; revision: number } };
      expect(retryBody.note.content).toBe("abcd");
      expect(retryBody.note.revision).toBe(1);
    });

    it("deletes a note", async () => {
      const createRes = await req("/api/notes", {
        method: "POST",
        headers: authHeaders(),
        body: "{}",
      });
      const { note } = (await createRes.json()) as { note: { id: string } };

      const delRes = await req(`/api/notes/${note.id}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      expect(delRes.status).toBe(200);

      const getRes = await req(`/api/notes/${note.id}`, { headers: authHeaders() });
      expect(getRes.status).toBe(404);
    });

    it("soft-deleted note can be restored", async () => {
      const createRes = await req("/api/notes", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ content: "restore me" }),
      });
      const { note } = (await createRes.json()) as { note: { id: string } };

      // Delete
      await req(`/api/notes/${note.id}`, { method: "DELETE", headers: authHeaders() });
      const listRes = await req("/api/notes", { headers: authHeaders() });
      expect(((await listRes.json()) as { notes: unknown[] }).notes).toHaveLength(0);

      // Restore
      const restoreRes = await req(`/api/notes/${note.id}/restore`, {
        method: "POST",
        headers: authHeaders(),
      });
      expect(restoreRes.status).toBe(200);

      // Should be back
      const getRes = await req(`/api/notes/${note.id}`, { headers: authHeaders() });
      expect(getRes.status).toBe(200);
    });

    it("lists deleted notes in trash", async () => {
      const createRes = await req("/api/notes", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ content: "trash me" }),
      });
      const { note } = (await createRes.json()) as { note: { id: string } };
      await req(`/api/notes/${note.id}`, { method: "DELETE", headers: authHeaders() });

      const trashRes = await req("/api/notes/trash/list", { headers: authHeaders() });
      expect(trashRes.status).toBe(200);
      const body = (await trashRes.json()) as { notes: { id: string }[] };
      expect(body.notes).toHaveLength(1);
      expect(body.notes[0].id).toBe(note.id);
    });

    it("permanently deletes a note", async () => {
      const createRes = await req("/api/notes", {
        method: "POST",
        headers: authHeaders(),
        body: "{}",
      });
      const { note } = (await createRes.json()) as { note: { id: string } };
      await req(`/api/notes/${note.id}`, { method: "DELETE", headers: authHeaders() });

      const permRes = await req(`/api/notes/${note.id}/permanent`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      expect(permRes.status).toBe(200);

      // Can't restore anymore
      const restoreRes = await req(`/api/notes/${note.id}/restore`, {
        method: "POST",
        headers: authHeaders(),
      });
      expect(restoreRes.status).toBe(404);
    });

    it("isolates notes between users", async () => {
      await req("/api/notes", {
        method: "POST",
        headers: { ...authHeaders(), "X-Test-User-Id": "user-1" },
        body: JSON.stringify({ content: "user1 note" }),
      });

      const res = await req("/api/notes", {
        headers: { ...authHeaders(), "X-Test-User-Id": "user-2" },
      });
      const body = (await res.json()) as { notes: unknown[] };
      expect(body.notes).toEqual([]);
    });

    it("list returns stats but not content", async () => {
      await req("/api/notes", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ content: "some content here" }),
      });

      const res = await req("/api/notes", { headers: authHeaders() });
      const body = (await res.json()) as { notes: Record<string, unknown>[] };
      expect(body.notes).toHaveLength(1);
      expect(body.notes[0]).not.toHaveProperty("content");
      expect(body.notes[0]).toHaveProperty("word_count");
      expect(body.notes[0]).toHaveProperty("preview");
    });

    it("searches notes by content", async () => {
      await req("/api/notes", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ content: "# Apples\n\nI love apples" }),
      });
      await req("/api/notes", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ content: "# Bananas\n\nI love bananas" }),
      });

      const res = await req("/api/notes?q=apples", { headers: authHeaders() });
      const body = (await res.json()) as { notes: Record<string, unknown>[] };
      expect(body.notes).toHaveLength(1);
      expect(body.notes[0].title).toBe("Apples");
    });

    it("returns all notes when search is empty", async () => {
      await req("/api/notes", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ content: "note one" }),
      });
      await req("/api/notes", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ content: "note two" }),
      });

      const res = await req("/api/notes?q=", { headers: authHeaders() });
      const body = (await res.json()) as { notes: unknown[] };
      expect(body.notes).toHaveLength(2);
    });
  });

  describe("folder metadata", () => {
    it("lists folder metadata", async () => {
      await db
        .prepare(
          "INSERT INTO folder_metadata (user_id, path, icon_type, icon_value) VALUES (?, ?, ?, ?)",
        )
        .bind(TEST_USER_ID, "Work", "emoji", "💼")
        .run();

      const res = await req("/api/folders", { headers: authHeaders() });
      expect(res.status).toBe(200);
      const body = (await res.json()) as { folders: unknown[] };
      expect(body.folders).toEqual([{ path: "Work", icon_type: "emoji", icon_value: "💼" }]);
    });

    it("saves and clears a folder icon", async () => {
      const saveRes = await req("/api/folders/icon", {
        method: "PUT",
        headers: authHeaders(),
        body: JSON.stringify({ path: "Projects", icon_type: "lucide", icon_value: "star" }),
      });
      expect(saveRes.status).toBe(200);

      const listRes = await req("/api/folders", { headers: authHeaders() });
      expect(((await listRes.json()) as { folders: unknown[] }).folders).toEqual([
        { path: "Projects", icon_type: "lucide", icon_value: "star" },
      ]);

      const clearRes = await req("/api/folders/icon", {
        method: "PUT",
        headers: authHeaders(),
        body: JSON.stringify({ path: "Projects", icon_type: null, icon_value: null }),
      });
      expect(clearRes.status).toBe(200);

      const afterClearRes = await req("/api/folders", { headers: authHeaders() });
      expect(((await afterClearRes.json()) as { folders: unknown[] }).folders).toEqual([]);
    });

    it("isolates folder metadata between users", async () => {
      await req("/api/folders/icon", {
        method: "PUT",
        headers: { ...authHeaders(), "X-Test-User-Id": "user-1" },
        body: JSON.stringify({ path: "Work", icon_type: "emoji", icon_value: "💼" }),
      });

      const res = await req("/api/folders", {
        headers: { ...authHeaders(), "X-Test-User-Id": "user-2" },
      });
      expect(((await res.json()) as { folders: unknown[] }).folders).toEqual([]);
    });
  });

  describe("attachments", () => {
    async function createNote(): Promise<string> {
      const res = await req("/api/notes", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ content: "# With files" }),
      });
      const { note } = (await res.json()) as { note: { id: string } };
      return note.id;
    }

    async function upload(noteId: string, name = "hello.txt") {
      const initRes = await req(`/api/attachments/notes/${noteId}/upload-url`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ filename: name, contentType: "text/plain", size: 5 }),
      });
      expect(initRes.status).toBe(200);
      const init = (await initRes.json()) as { uploadUrl: string; attachment: { id: string } };
      const putRes = await req(init.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": "text/plain", "Content-Length": "5" },
        body: "hello",
      });
      expect(putRes.status).toBe(201);
      return init.attachment.id;
    }

    it("uploads, lists, and downloads an attachment", async () => {
      const noteId = await createNote();
      const attachmentId = await upload(noteId);

      const listRes = await req(`/api/attachments/notes/${noteId}`, { headers: authHeaders() });
      expect(listRes.status).toBe(200);
      const list = (await listRes.json()) as { attachments: { id: string; filename: string }[] };
      expect(list.attachments).toEqual([
        expect.objectContaining({ id: attachmentId, filename: "hello.txt" }),
      ]);

      const fileRes = await req(`/api/attachments/${attachmentId}/content`, {
        headers: authHeaders(),
      });
      expect(fileRes.status).toBe(200);
      expect(fileRes.headers.get("content-type")).toBe("text/plain");
      expect(await fileRes.text()).toBe("hello");
    });

    it("removes an attachment when its markdown reference is removed on save", async () => {
      const noteId = await createNote();
      const attachmentId = await upload(noteId);

      await req(`/api/notes/${noteId}`, {
        method: "PUT",
        headers: authHeaders(),
        body: JSON.stringify({
          content: `# With files\n\n[hello.txt](/api/attachments/${attachmentId}/content)`,
        }),
      });
      let listRes = await req(`/api/attachments/notes/${noteId}`, { headers: authHeaders() });
      expect(((await listRes.json()) as { attachments: unknown[] }).attachments).toHaveLength(1);

      await req(`/api/notes/${noteId}`, {
        method: "PUT",
        headers: authHeaders(),
        body: JSON.stringify({ content: "# With files\n\nremoved" }),
      });

      listRes = await req(`/api/attachments/notes/${noteId}`, { headers: authHeaders() });
      expect(((await listRes.json()) as { attachments: unknown[] }).attachments).toEqual([]);
      const fileRes = await req(`/api/attachments/${attachmentId}/content`, {
        headers: authHeaders(),
      });
      expect(fileRes.status).toBe(404);
    });

    it("isolates attachment downloads between users", async () => {
      const noteRes = await req("/api/notes", {
        method: "POST",
        headers: { ...authHeaders(), "X-Test-User-Id": "user-a" },
        body: JSON.stringify({ content: "# A" }),
      });
      const { note } = (await noteRes.json()) as { note: { id: string } };
      const initRes = await req(`/api/attachments/notes/${note.id}/upload-url`, {
        method: "POST",
        headers: { ...authHeaders(), "X-Test-User-Id": "user-a" },
        body: JSON.stringify({ filename: "a.txt", contentType: "text/plain", size: 5 }),
      });
      const init = (await initRes.json()) as { uploadUrl: string; attachment: { id: string } };
      await req(init.uploadUrl, {
        method: "PUT",
        headers: {
          "Content-Type": "text/plain",
          "Content-Length": "5",
          "X-Test-User-Id": "user-a",
        },
        body: "hello",
      });

      const res = await req(`/api/attachments/${init.attachment.id}/content`, {
        headers: { ...authHeaders(), "X-Test-User-Id": "user-b" },
      });
      expect(res.status).toBe(404);
    });
  });

  describe("backlinks", () => {
    async function createNote(content: string): Promise<string> {
      const res = await req("/api/notes", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ content }),
      });
      const { note } = (await res.json()) as { note: { id: string } };
      return note.id;
    }

    it("returns empty when no notes link to the target", async () => {
      const target = await createNote("# Target\n\nplain note");
      const res = await req(`/api/notes/${target}/backlinks`, { headers: authHeaders() });
      const body = (await res.json()) as { backlinks: unknown[] };
      expect(body.backlinks).toEqual([]);
    });

    it("populates note_refs on save and lists backlinks", async () => {
      const target = await createNote("# Target");
      const linker = await createNote(`# Links\n\nsee [[${target}|Target]] for context`);

      const res = await req(`/api/notes/${target}/backlinks`, { headers: authHeaders() });
      const body = (await res.json()) as { backlinks: { id: string; title: string }[] };
      expect(body.backlinks).toHaveLength(1);
      expect(body.backlinks[0].id).toBe(linker);
      expect(body.backlinks[0].title).toBe("Links");
    });

    it("removes backlink when the wiki-link is removed from the source", async () => {
      const target = await createNote("# Target");
      const linker = await createNote(`# Links\n\nsee [[${target}|Target]]`);

      // Remove the link by overwriting the linker's content
      await req(`/api/notes/${linker}`, {
        method: "PUT",
        headers: authHeaders(),
        body: JSON.stringify({ content: "# Links\n\nno more link" }),
      });

      const res = await req(`/api/notes/${target}/backlinks`, { headers: authHeaders() });
      const body = (await res.json()) as { backlinks: unknown[] };
      expect(body.backlinks).toEqual([]);
    });

    it("ignores self-references", async () => {
      const id = await createNote("# A");
      // Update to reference itself
      await req(`/api/notes/${id}`, {
        method: "PUT",
        headers: authHeaders(),
        body: JSON.stringify({ content: `# A\n\n[[${id}|self]]` }),
      });

      const res = await req(`/api/notes/${id}/backlinks`, { headers: authHeaders() });
      const body = (await res.json()) as { backlinks: unknown[] };
      expect(body.backlinks).toEqual([]);
    });

    it("excludes trashed source notes from backlinks", async () => {
      const target = await createNote("# Target");
      const linker = await createNote(`# Links\n\n[[${target}|Target]]`);

      await req(`/api/notes/${linker}`, { method: "DELETE", headers: authHeaders() });

      const res = await req(`/api/notes/${target}/backlinks`, { headers: authHeaders() });
      const body = (await res.json()) as { backlinks: unknown[] };
      expect(body.backlinks).toEqual([]);
    });

    it("scopes backlinks per user", async () => {
      const target = await req("/api/notes", {
        method: "POST",
        headers: { ...authHeaders(), "X-Test-User-Id": "user-a" },
        body: JSON.stringify({ content: "# Target" }),
      });
      const { note: targetNote } = (await target.json()) as { note: { id: string } };

      // user-b creates a note linking to user-a's note (won't happen in real
      // UI but the data layer must isolate)
      await req("/api/notes", {
        method: "POST",
        headers: { ...authHeaders(), "X-Test-User-Id": "user-b" },
        body: JSON.stringify({ content: `[[${targetNote.id}|cross]]` }),
      });

      const res = await req(`/api/notes/${targetNote.id}/backlinks`, {
        headers: { ...authHeaders(), "X-Test-User-Id": "user-a" },
      });
      const body = (await res.json()) as { backlinks: unknown[] };
      expect(body.backlinks).toEqual([]);
    });
  });

  describe("version history", () => {
    async function createNote(content: string): Promise<string> {
      const res = await req("/api/notes", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ content }),
      });
      const { note } = (await res.json()) as { note: { id: string } };
      return note.id;
    }

    async function createVersion(noteId: string): Promise<string> {
      await req(`/api/notes/${noteId}`, {
        method: "PUT",
        headers: authHeaders(),
        body: JSON.stringify({ content: "# Updated\n\nnew content" }),
      });
      const versionsRes = await req(`/api/notes/${noteId}/versions`, { headers: authHeaders() });
      const body = (await versionsRes.json()) as { versions: { id: string }[] };
      expect(body.versions).toHaveLength(1);
      return body.versions[0].id;
    }

    it("returns a version only for its owning note", async () => {
      const noteA = await createNote("# A\n\noriginal");
      const noteB = await createNote("# B\n\nother");
      const versionId = await createVersion(noteA);

      const res = await req(`/api/notes/${noteB}/versions/${versionId}`, {
        headers: authHeaders(),
      });
      expect(res.status).toBe(404);
    });

    it("does not restore a version into a different note", async () => {
      const noteA = await createNote("# A\n\noriginal");
      const noteB = await createNote("# B\n\nother");
      const versionId = await createVersion(noteA);

      const res = await req(`/api/notes/${noteB}/versions/${versionId}/restore`, {
        method: "POST",
        headers: authHeaders(),
      });
      expect(res.status).toBe(404);

      const noteBRes = await req(`/api/notes/${noteB}`, { headers: authHeaders() });
      const body = (await noteBRes.json()) as { note: { content: string } };
      expect(body.note.content).toBe("# B\n\nother");
    });
  });
});
