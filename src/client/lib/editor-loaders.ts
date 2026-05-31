import type { ComponentType } from "react";
import type { MarkdownEditorProps } from "../components/MarkdownEditor";
import type { RichTextEditorProps } from "../components/RichTextEditor";
import type { RichTextPreviewProps } from "../components/RichTextPreview";
import type { EditorMode } from "../types";

const SETTINGS_KEY = "inkling-settings";
const DEFAULT_EDITOR_MODE: EditorMode = "richtext";

type LazyModule<TProps> = { default: ComponentType<TProps> };

let markdownEditorPromise: Promise<LazyModule<MarkdownEditorProps>> | null = null;
let richTextEditorPromise: Promise<LazyModule<RichTextEditorProps>> | null = null;
let richTextPreviewPromise: Promise<LazyModule<RichTextPreviewProps>> | null = null;

export function loadMarkdownEditor() {
  markdownEditorPromise ??= import("../components/MarkdownEditor").then((module) => ({
    default: module.MarkdownEditor,
  }));
  return markdownEditorPromise;
}

export function loadRichTextEditor() {
  richTextEditorPromise ??= import("../components/RichTextEditor").then((module) => ({
    default: module.RichTextEditor,
  }));
  return richTextEditorPromise;
}

export function loadRichTextPreview() {
  richTextPreviewPromise ??= import("../components/RichTextPreview").then((module) => ({
    default: module.RichTextPreview,
  }));
  return richTextPreviewPromise;
}

export function preloadEditorMode(mode: EditorMode) {
  if (mode === "markdown") {
    void loadMarkdownEditor();
  } else if (mode === "richtext") {
    void loadRichTextEditor();
  } else {
    void loadMarkdownEditor();
    void loadRichTextPreview();
  }
}

export function preloadCachedDefaultEditorMode() {
  preloadEditorMode(getCachedDefaultEditorMode());
}

function getCachedDefaultEditorMode(): EditorMode {
  if (typeof window === "undefined") return DEFAULT_EDITOR_MODE;
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    const mode = raw ? JSON.parse(raw).defaultMode : null;
    return mode === "markdown" || mode === "richtext" || mode === "split"
      ? mode
      : DEFAULT_EDITOR_MODE;
  } catch {
    return DEFAULT_EDITOR_MODE;
  }
}
