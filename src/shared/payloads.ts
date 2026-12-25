import { z } from "zod";

// The Worker validates these payloads at runtime. Browser code imports only the types.
export const noteBodySchema = z.object({
  title: z.string().optional(),
  content: z.string().optional(),
});

export const createNoteSchema = noteBodySchema.extend({ folder: z.string().optional() });

const markdownOpSchema = z.object({
  start: z.number().int().nonnegative(),
  deleteCount: z.number().int().nonnegative(),
  insert: z.string(),
});

export const noteOpsBodySchema = z.object({
  clientId: z.string().min(1).max(160),
  clientSeq: z.number().int().nonnegative(),
  baseRevision: z.number().int().nonnegative(),
  ops: z.array(markdownOpSchema).min(1).max(100),
});

export const pinSchema = z.object({
  pinned: z.boolean(),
});

export const folderSchema = z.object({
  folder: z.string().nullable(),
});

export const folderIconSchema = z.object({
  path: z.string().trim().min(1).max(300),
  icon_type: z.enum(["emoji", "lucide"]).nullable(),
  icon_value: z.string().trim().min(1).max(80).nullable(),
});

export const MAX_ATTACHMENT_BYTES = 50 * 1024 * 1024;

export const uploadUrlSchema = z.object({
  filename: z.string().trim().min(1).max(240),
  contentType: z.string().trim().min(1).max(160).optional(),
  size: z.number().int().min(1).max(MAX_ATTACHMENT_BYTES),
});

export type CreateNoteInput = z.input<typeof createNoteSchema>;
export type NoteBodyInput = z.input<typeof noteBodySchema>;
export type NoteOpsBodyInput = z.input<typeof noteOpsBodySchema>;
export type FolderIconInput = z.input<typeof folderIconSchema>;
export type UploadUrlInput = z.input<typeof uploadUrlSchema>;
export type PinInput = z.input<typeof pinSchema>;
export type FolderInput = z.input<typeof folderSchema>;
export type NoteOps = z.output<typeof noteOpsBodySchema>;
export type MarkdownOp = z.output<typeof markdownOpSchema>;
