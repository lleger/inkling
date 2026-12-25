import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { emitToast } from "../context/UIContext";
import { queryKeys, settingsQuery } from "../lib/queries";
import { saveSettings } from "../lib/api";
import { DEFAULT_SETTINGS, SETTINGS_STORAGE_KEY, getCachedSettings } from "../lib/settings";
import type { Settings } from "../types";

export type { Settings, AccentColor } from "../types";

export function useSettings() {
  const qc = useQueryClient();
  const { data: settings = DEFAULT_SETTINGS, isFetched } = useQuery({
    ...settingsQuery(),
    initialData: getCachedSettings,
    refetchOnMount: "always",
  });

  const { mutate: save } = useMutation({
    mutationFn: saveSettings,
    onError: () => {
      emitToast({ message: "Settings could not be saved. Check your connection." });
    },
  });

  const update = useCallback(
    (partial: Partial<Settings>) => {
      const current = qc.getQueryData<Settings>(queryKeys.settings) ?? settings;
      const next = { ...current, ...partial };
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
      qc.setQueryData(queryKeys.settings, next);
      save(next);
    },
    [qc, save, settings],
  );

  return { settings, update, loaded: isFetched };
}
