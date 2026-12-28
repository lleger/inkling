import { notifyTabs } from "./tab-sync";
import type {
  CreateNoteInput,
  NoteBodyInput,
  NoteOpsBodyInput,
  FolderIconInput,
  UploadUrlInput,
  PinInput,
  FolderInput,
} from "../../shared/payloads";
import type {
  Note,
  NoteMeta,
  DeletedNoteMeta,
  NoteVersionMeta,
  NoteVersion,
  Settings,
  OgPreview,
  BacklinkMeta,
  FolderMetadata,
  FolderIconType,
  AttachmentMeta,
} from "../types";
import type { MarkdownOp } from "../../shared/markdown-ops";

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
  });
  if (!res.ok) {
    throw new Error(`API error: ${res.status}`);
  }
  if (options?.method && !path.endsWith("/upload-url")) notifyTabs(path);
  return res.json();
}

export async function fetchNotes(query?: string): Promise<NoteMeta[]> {
  const url = query ? `/api/notes?q=${encodeURIComponent(query)}` : "/api/notes";
  const data = await request<{ notes: NoteMeta[] }>(url);
  return data.notes;
}

export async function fetchNote(id: string): Promise<Note> {
  const data = await request<{ note: Note }>(`/api/notes/${id}`);
  return data.note;
}

export async function createNote(options?: CreateNoteInput): Promise<Note> {
  const data = await request<{ note: Note }>("/api/notes", {
    method: "POST",
    body: JSON.stringify(options || {}),
  });
  return data.note;
}

export async function updateNote(id: string, updates: NoteBodyInput): Promise<Note> {
  const data = await request<{ note: Note }>(`/api/notes/${id}`, {
    method: "PUT",
    body: JSON.stringify(updates),
  });
  return data.note;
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

export class NoteOpsConflictError extends Error {
  note: Note;
  ops: StoredMarkdownOp[];

  constructor(note: Note, ops: StoredMarkdownOp[]) {
    super("Note operation conflict");
    this.note = note;
    this.ops = ops;
  }
}

export async function applyNoteOps(
  id: string,
  body: NoteOpsBodyInput,
): Promise<{ note: Note; applied: number }> {
  const res = await fetch(`/api/notes/${id}/ops`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as
    | { note: Note; applied: number }
    | { error: string; note?: Note; ops?: StoredMarkdownOp[] };
  if (res.status === 409 && "note" in data && data.note) {
    throw new NoteOpsConflictError(data.note, "ops" in data && data.ops ? data.ops : []);
  }
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  notifyTabs(`/api/notes/${id}/ops`);
  return data as { note: Note; applied: number };
}

export async function deleteNote(id: string): Promise<void> {
  await request(`/api/notes/${id}`, { method: "DELETE" });
}

export async function pinNote(id: string, pinned: boolean): Promise<NoteMeta> {
  const data = await request<{ note: NoteMeta }>(`/api/notes/${id}/pin`, {
    method: "PUT",
    body: JSON.stringify({ pinned } satisfies PinInput),
  });
  return data.note;
}

export async function restoreNote(id: string): Promise<void> {
  await request(`/api/notes/${id}/restore`, { method: "POST" });
}

export async function fetchTrash(): Promise<DeletedNoteMeta[]> {
  const data = await request<{ notes: DeletedNoteMeta[] }>("/api/notes/trash/list");
  return data.notes;
}

export async function permanentlyDeleteNote(id: string): Promise<void> {
  await request(`/api/notes/${id}/permanent`, { method: "DELETE" });
}

export async function moveNoteToFolder(id: string, folder: string | null): Promise<NoteMeta> {
  const data = await request<{ note: NoteMeta }>(`/api/notes/${id}/folder`, {
    method: "PUT",
    body: JSON.stringify({ folder } satisfies FolderInput),
  });
  return data.note;
}

export async function fetchVersions(noteId: string): Promise<NoteVersionMeta[]> {
  const data = await request<{ versions: NoteVersionMeta[] }>(`/api/notes/${noteId}/versions`);
  return data.versions;
}

export async function fetchVersion(noteId: string, versionId: string): Promise<NoteVersion> {
  const data = await request<{ version: NoteVersion }>(
    `/api/notes/${noteId}/versions/${versionId}`,
  );
  return data.version;
}

export async function restoreVersion(noteId: string, versionId: string): Promise<Note> {
  const data = await request<{ note: Note }>(`/api/notes/${noteId}/versions/${versionId}/restore`, {
    method: "POST",
  });
  return data.note;
}

export async function fetchSettings(): Promise<Partial<Settings>> {
  const data = await request<{ settings: Partial<Settings> }>("/api/settings");
  return data.settings;
}

export async function saveSettings(settings: Settings): Promise<void> {
  await request("/api/settings", {
    method: "PUT",
    body: JSON.stringify(settings),
  });
}

export async function fetchOgPreview(
  url: string,
  opts?: { refresh?: boolean },
): Promise<OgPreview> {
  const qs = new URLSearchParams({ url });
  if (opts?.refresh) qs.set("refresh", "1");
  return request<OgPreview>(`/api/og?${qs.toString()}`);
}

export async function fetchBacklinks(noteId: string): Promise<BacklinkMeta[]> {
  const data = await request<{ backlinks: BacklinkMeta[] }>(`/api/notes/${noteId}/backlinks`);
  return data.backlinks;
}

export async function fetchFolderMetadata(): Promise<FolderMetadata[]> {
  const data = await request<{ folders: FolderMetadata[] }>("/api/folders");
  return data.folders;
}

export async function saveFolderIcon(
  path: string,
  icon: { icon_type: FolderIconType; icon_value: string } | null,
): Promise<void> {
  await request("/api/folders/icon", {
    method: "PUT",
    body: JSON.stringify({
      path,
      icon_type: icon?.icon_type ?? null,
      icon_value: icon?.icon_value ?? null,
    } satisfies FolderIconInput),
  });
}

export async function fetchAttachments(noteId: string): Promise<AttachmentMeta[]> {
  const data = await request<{ attachments: AttachmentMeta[] }>(`/api/attachments/notes/${noteId}`);
  return data.attachments;
}

export async function uploadAttachment(noteId: string, file: File): Promise<AttachmentMeta> {
  const init = await request<{
    attachment: AttachmentMeta;
    uploadUrl: string;
    method: "PUT";
  }>(`/api/attachments/notes/${noteId}/upload-url`, {
    method: "POST",
    body: JSON.stringify({
      filename: file.name || "attachment",
      contentType: file.type || "application/octet-stream",
      size: file.size,
    } satisfies UploadUrlInput),
  });

  const upload = await fetch(init.uploadUrl, {
    method: init.method,
    headers: {
      "Content-Type": file.type || "application/octet-stream",
    },
    body: file,
  });
  if (!upload.ok) throw new Error(`Attachment upload failed: ${upload.status}`);
  const data = (await upload.json()) as { attachment: AttachmentMeta };
  notifyTabs(`/api/attachments/notes/${noteId}`);
  return data.attachment;
}

export async function deleteAttachment(id: string): Promise<void> {
  await request(`/api/attachments/${id}`, { method: "DELETE" });
}
