import type { QueryClient } from "@tanstack/react-query";
import { queryKeys } from "./query-keys";

let channel: BroadcastChannel | undefined;

// Only broadcast invalidations. The receiving tab reads through its own session.
export function notifyTabs(path: string) {
  channel?.postMessage(path);
}

export function connectTabs(qc: QueryClient, userId: string) {
  if (typeof BroadcastChannel === "undefined") return;
  let connection: BroadcastChannel;
  try {
    connection = new BroadcastChannel("inkling:" + userId);
  } catch {
    // Storage-restricted contexts may expose the API but reject construction.
    return;
  }
  channel = connection;
  connection.addEventListener("message", ({ data }) => {
    if (typeof data !== "string") return;
    const [, , resource, id] = data.split("/");
    const refresh = (queryKey: readonly string[], exact = false) =>
      void qc.invalidateQueries({ queryKey, exact });
    switch (resource) {
      case "settings":
        refresh(queryKeys.settings);
        break;
      case "folders":
        refresh(queryKeys.folderMetadata);
        break;
      case "attachments":
        refresh(["attachments"]);
        break;
      case "notes":
        refresh(queryKeys.notes, true);
        refresh(queryKeys.trash);
        refresh(["backlinks"]);
        if (id) {
          refresh(queryKeys.note(id));
          refresh(queryKeys.versions(id));
          refresh(queryKeys.attachments(id));
        }
    }
  });

  return () => {
    connection.close();
    if (channel === connection) channel = undefined;
  };
}
