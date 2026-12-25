import type { Settings } from "../types";
import { DEFAULT_DAILY_NOTE_TEMPLATE } from "./daily-notes";

export const SETTINGS_STORAGE_KEY = "inkling-settings";

export const DEFAULT_SETTINGS: Settings = {
  theme: "system",
  accent: "orange",
  defaultMode: "richtext",
  copyMarkdownByDefault: false,
  smartTypography: true,
  dailyNoteFolder: "Daily",
  dailyNoteTemplate: DEFAULT_DAILY_NOTE_TEMPLATE,
};

export function getCachedSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {}
  return DEFAULT_SETTINGS;
}
