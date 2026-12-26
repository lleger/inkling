import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { makeQueryWrapper } from "../hooks/test-utils";
import { Route } from "../routes/_app.notes.$id";
import { applyNoteOps, fetchNote } from "./api";
import type { Note } from "../types";

vi.mock("@tanstack/react-router", async () => ({
  ...(await vi.importActual<typeof import("@tanstack/react-router")>("@tanstack/react-router")),
  createFileRoute: () => (options: unknown) => ({ options, useParams: () => ({ id: "n" }) }),
}));
vi.mock("../components/Editor", () => ({
  Editor: ({ content, onChange }: { content: string; onChange: (text: string) => void }) => (
    <textarea defaultValue={content} onChange={(e) => onChange(e.target.value)} />
  ),
}));
vi.mock("../context/UIContext", () => ({
  useUI: () => ({ setSaveStatus: vi.fn(), showToast: vi.fn() }),
}));
vi.mock("../hooks/useSettings", () => ({
  useSettings: () => ({ settings: { defaultMode: "markdown" } }),
}));
vi.mock("../hooks/useDailyNote", () => ({ useDailyNote: () => ({}) }));
vi.mock("./editor-loaders", () => ({ preloadEditorMode: vi.fn() }));
vi.mock("./api");

const EditorRoute = Route.options.component!;
await EditorRoute.preload?.();
const note = { id: "n", content: "abc", title: "abc", revision: 0, folder: null } as Note;
function openEditor() {
  const { qc, Wrapper } = makeQueryWrapper();
  qc.setDefaultOptions({ queries: { staleTime: Infinity } });
  qc.setQueryData(["notes", "n"], note);
  const view = render(<EditorRoute />, { wrapper: Wrapper });
  return { qc, editor: () => view.container.querySelector("textarea")! };
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.useRealTimers();
});

it("applies newer revisions to clean editors and preserves dirty drafts", async () => {
  vi.useFakeTimers();
  const { qc, editor } = openEditor();
  const receive = async (revision: number, content: string) =>
    act(async () => {
      qc.setQueryData(["notes", "n"], { ...note, revision, content });
      await vi.advanceTimersByTimeAsync(10);
    });
  await receive(2, "new");
  expect(editor().value).toBe("new");
  await receive(1, "old");
  expect(editor().value).toBe("new");
  fireEvent.change(editor(), { target: { value: "draft" } });
  await receive(3, "remote");
  expect(editor().value).toBe("draft");
  expect(fetchNote).not.toHaveBeenCalled();
});

it("uses separate editor identities and retries a lost response with the same operation", async () => {
  vi.useFakeTimers();
  const save = vi.mocked(applyNoteOps);
  save
    .mockRejectedValueOnce(new Error("lost response"))
    .mockResolvedValue({ note: { ...note, content: "abcd", revision: 1 }, applied: 1 });
  const first = openEditor();
  const second = openEditor();
  fireEvent.change(first.editor(), { target: { value: "abcd" } });
  fireEvent.change(second.editor(), { target: { value: "abcd" } });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(3600);
  });
  expect(save).toHaveBeenCalledTimes(3);
  expect(save.mock.calls[0][1].clientId).not.toEqual(save.mock.calls[1][1].clientId);
  expect(save.mock.calls[2]).toEqual(save.mock.calls[0]);
});

it("saves only additional typing after a rebased acknowledgement", async () => {
  vi.useFakeTimers();
  const save = vi.mocked(applyNoteOps);
  let resolve!: (value: Awaited<ReturnType<typeof applyNoteOps>>) => void;
  save
    .mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    )
    .mockResolvedValueOnce({ note: { ...note, content: "Xabcde", revision: 3 }, applied: 1 });
  const { editor } = openEditor();
  fireEvent.change(editor(), { target: { value: "abcd" } });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1600);
  });
  fireEvent.change(editor(), { target: { value: "abcde" } });
  await act(async () => {
    resolve({ note: { ...note, content: "Xabcd", revision: 2 }, applied: 1 });
    await vi.advanceTimersByTimeAsync(2000);
  });
  expect(save).toHaveBeenCalledTimes(2);
  expect(save.mock.calls[1][1]).toMatchObject({
    baseRevision: 2,
    clientSeq: 1,
    ops: [{ start: 5, deleteCount: 0, insert: "e" }],
  });
  expect(editor().value).toBe("Xabcde");
});
