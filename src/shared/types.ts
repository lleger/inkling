// Shared types between client and worker.
// Both bundles import from here to avoid duplication.

export interface Note {
  id: string;
  user_id: string;
  title: string;
  content: string;
  preview: string;
  word_count: number;
  task_done: number;
  task_total: number;
  tags: string;
  revision: number;
  pinned: number;
  folder: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface NoteMeta {
  id: string;
  title: string;
  preview: string;
  word_count: number;
  task_done: number;
  task_total: number;
  tags: string;
  pinned: number;
  folder: string | null;
  created_at: string;
  updated_at: string;
}

export interface DeletedNoteMeta {
  id: string;
  title: string;
  deleted_at: string;
  created_at: string;
}

export interface User {
  sub: string;
  email: string;
}

export type SaveStatus = "saved" | "saving" | "unsaved" | "failed";
export type EditorMode = "markdown" | "richtext" | "split";
export type AccentColor =
  | "green"
  | "blue"
  | "indigo"
  | "purple"
  | "orange"
  | "rose"
  | "teal"
  | "yellow"
  | "slate";

export interface NoteVersionMeta {
  id: string;
  note_id: string;
  title: string;
  preview: string;
  word_count: number;
  created_at: string;
}

export interface NoteVersion {
  id: string;
  note_id: string;
  user_id: string;
  content: string;
  title: string;
  preview: string;
  word_count: number;
  created_at: string;
}

export interface Settings {
  theme: "light" | "dark" | "system";
  accent: AccentColor;
  defaultMode: EditorMode;
  copyMarkdownByDefault: boolean;
  smartTypography: boolean;
  dailyNoteFolder: string;
  dailyNoteTemplate: string;
}

export interface BacklinkMeta {
  id: string;
  title: string;
  preview: string;
  updated_at: string;
}

export type FolderIconType = "emoji" | "lucide";

export interface FolderMetadata {
  path: string;
  icon_type: FolderIconType;
  icon_value: string;
}

export interface OgPreview {
  url: string;
  finalUrl: string;
  title: string | null;
  description: string | null;
  image: string | null;
  siteName: string | null;
  favicon: string | null;
}

export interface AttachmentMeta {
  id: string;
  note_id: string;
  filename: string;
  content_type: string;
  size: number;
  created_at: string;
  url: string;
}
