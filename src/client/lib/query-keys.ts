export const queryKeys = {
  notes: ["notes"] as const,
  note: (id: string) => ["notes", id] as const,
  trash: ["trash"] as const,
  versions: (noteId: string) => ["versions", noteId] as const,
  version: (noteId: string, versionId: string) => ["versions", noteId, versionId] as const,
  user: ["user"] as const,
  settings: ["settings"] as const,
  ogPreview: (url: string) => ["og", url] as const,
  backlinks: (noteId: string) => ["backlinks", noteId] as const,
  folderMetadata: ["folder-metadata"] as const,
  attachments: (noteId: string) => ["attachments", noteId] as const,
};
