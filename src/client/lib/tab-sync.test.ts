// @vitest-environment node
import { QueryClient } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import { connectTabs } from "./tab-sync";
import { applyNoteOps, deleteNote } from "./api";

it("refreshes affected queries only in other tabs of the same user after commit", async () => {
  const source = new QueryClient();
  const peer = new QueryClient();
  const other = new QueryClient();
  const clients = [other, peer, source];
  const close = clients.map((qc) => connectTabs(qc, qc === other ? "other" : "owner"));
  for (const qc of clients) {
    qc.setQueryData(["notes", "a"], {});
    qc.setQueryData(["notes", "b"], {});
    qc.setQueryData(["settings"], {});
  }
  const stale = (qc: QueryClient, ...key: string[]) => qc.getQueryState(key)?.isInvalidated;
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({}, { status: 500 }))
    .mockResolvedValueOnce(Response.json({ note: { id: "a" }, applied: 1 }));
  vi.stubGlobal("fetch", fetch);
  try {
    await expect(deleteNote("b")).rejects.toThrow("API error: 500");
    await applyNoteOps("a", {
      clientId: "tab",
      clientSeq: 0,
      baseRevision: 0,
      ops: [{ start: 0, deleteCount: 0, insert: "x" }],
    });
    await vi.waitFor(() => expect(stale(peer, "notes", "a")).toBe(true));
    expect(stale(peer, "notes", "b")).toBe(false);
    expect(stale(peer, "settings")).toBe(false);
    expect(stale(source, "notes", "a")).toBe(false);
    expect(stale(other, "notes", "a")).toBe(false);
  } finally {
    close.forEach((fn) => fn?.());
    clients.forEach((qc) => qc.clear());
    vi.unstubAllGlobals();
  }
});
