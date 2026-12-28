import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { makeQueryWrapper } from "../hooks/test-utils";
import { Route } from "../routes/_app.notes.$id";
import { applyNoteOps, fetchNote, NoteOpsConflictError, uploadAttachment } from "./api";
import { applyMarkdownOps } from "../../shared/markdown-ops";
import type { Note, AttachmentMeta } from "../types";

vi.mock("@tanstack/react-router", async () => ({
  ...(await vi.importActual<typeof import("@tanstack/react-router")>("@tanstack/react-router")),
  createFileRoute: () => (options: unknown) => ({ options, useParams: () => ({ id: "n" }) }),
}));
// Keep the real Editor (including its upload lifecycle); replace only Lexical's text input.
vi.mock("../components/EditorStatusLine", () => ({ EditorStatusLine: () => null }));
const { showToast, setSaveStatus } = vi.hoisted(() => ({
  showToast: vi.fn(),
  setSaveStatus: vi.fn(),
}));
vi.mock("../context/UIContext", () => ({
  useUI: () => ({ setSaveStatus, showToast }),
  emitToast: vi.fn(),
}));
vi.mock("../hooks/useSettings", () => ({
  useSettings: () => ({ settings: { defaultMode: "markdown" } }),
}));
vi.mock("../hooks/useDailyNote", () => ({ useDailyNote: () => ({}) }));
vi.mock("./editor-loaders", () => ({
  preloadEditorMode: vi.fn(),
  loadMarkdownEditor: async () => ({
    default: ({
      initialContent,
      onChange,
    }: {
      initialContent: string;
      onChange: (text: string) => void;
    }) => <textarea defaultValue={initialContent} onChange={(e) => onChange(e.target.value)} />,
  }),
  loadRichTextEditor: async () => ({ default: () => null }),
  loadRichTextPreview: async () => ({ default: () => null }),
}));
vi.mock("./api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./api")>()),
  applyNoteOps: vi.fn(),
  fetchNote: vi.fn(),
  uploadAttachment: vi.fn(),
}));

const EditorRoute = Route.options.component!;
await EditorRoute.preload?.();
const note = { id: "n", content: "abc", title: "abc", revision: 0, folder: null } as Note;
async function openEditor() {
  const { qc, Wrapper } = makeQueryWrapper();
  qc.setDefaultOptions({ queries: { staleTime: Infinity } });
  qc.setQueryData(["notes", "n"], note);
  let view!: ReturnType<typeof render>;
  await act(async () => {
    view = render(<EditorRoute />, { wrapper: Wrapper });
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(400);
  });
  expect(view.container.querySelector("textarea")?.value).toBe(note.content);
  return {
    qc,
    editor: () => view.container.querySelector("textarea")!,
    fileInput: () => view.container.querySelector<HTMLInputElement>('input[type="file"]')!,
    container: view.container,
  };
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.useRealTimers();
});

it("applies newer revisions to clean editors and preserves dirty drafts", async () => {
  vi.useFakeTimers();
  const { qc, editor } = await openEditor();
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
  const first = await openEditor();
  const second = await openEditor();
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
  const { editor } = await openEditor();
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

it("appends a delayed upload to the latest remote revision without losing peer edits", async () => {
  vi.useFakeTimers();
  const attachment: AttachmentMeta = {
    id: "att-1",
    note_id: "n",
    filename: "brief.pdf",
    content_type: "application/pdf",
    size: 5,
    created_at: "2026-01-01T00:00:00.000Z",
    url: "/api/attachments/att-1/content",
  };
  let finishUpload!: (value: AttachmentMeta) => void;
  vi.mocked(uploadAttachment).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finishUpload = resolve;
      }),
  );
  const { qc, editor, fileInput, container } = await openEditor();
  fireEvent.change(fileInput(), { target: { files: [new File(["hello"], "brief.pdf")] } });
  expect(uploadAttachment).toHaveBeenCalledTimes(1);

  const remote = { ...note, revision: 1, content: "peer edit: abc" };
  await act(async () => {
    qc.setQueryData(["notes", "n"], remote);
    await vi.advanceTimersByTimeAsync(10);
  });
  expect(editor().value).toBe(remote.content);
  const progressSurvivedReset = container.textContent?.includes("Uploading attachments");

  const insertion = "\n\n[brief.pdf](/api/attachments/att-1/content)\n";
  const save = vi.mocked(applyNoteOps);
  save.mockImplementationOnce(async (_id, input) => ({
    note: { ...remote, revision: 2, content: applyMarkdownOps(remote.content, input.ops) },
    applied: 1,
  }));
  await act(async () => {
    finishUpload(attachment);
    await vi.advanceTimersByTimeAsync(10);
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1600);
  });
  expect(save).toHaveBeenCalledTimes(1);
  expect(save.mock.calls[0][1]).toMatchObject({
    baseRevision: 1,
    ops: [{ start: remote.content.length, deleteCount: 0, insert: insertion }],
  });
  expect(qc.getQueryData<Note>(["notes", "n"])?.content).toBe(remote.content + insertion);
  expect(editor().value).toBe(remote.content + insertion);
  expect(progressSurvivedReset).toBe(true);
});

function peerConflict(content: string, op: { start: number; deleteCount: number; insert: string }) {
  return new NoteOpsConflictError({ ...note, revision: 1, content }, [
    {
      id: "peer-op",
      note_id: "n",
      revision: 1,
      client_id: "peer",
      client_seq: 0,
      op,
      created_at: "2026-01-01T00:00:00.000Z",
    },
  ]);
}

it("rebases non-overlapping edits rather than replacing the peer's saved text", async () => {
  vi.useFakeTimers();
  const save = vi.mocked(applyNoteOps);
  save
    .mockRejectedValueOnce(peerConflict("Xabc", { start: 0, deleteCount: 0, insert: "X" }))
    .mockImplementationOnce(async (_id, input) => ({
      note: { ...note, revision: 2, content: applyMarkdownOps("Xabc", input.ops) },
      applied: 1,
    }));
  const { qc, editor } = await openEditor();
  fireEvent.change(editor(), { target: { value: "abcY" } });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1600);
  });

  expect(save).toHaveBeenCalledTimes(2);
  expect(save.mock.calls[1][1]).toMatchObject({
    baseRevision: 1,
    clientSeq: save.mock.calls[0][1].clientSeq,
    ops: [{ start: 4, deleteCount: 0, insert: "Y" }],
  });
  expect(editor().value).toBe("XabcY");
  expect(qc.getQueryData<Note>(["notes", "n"])?.content).toBe("XabcY");
});

it("keeps an overlapping draft and warns instead of overwriting the peer revision", async () => {
  vi.useFakeTimers();
  const save = vi.mocked(applyNoteOps);
  const conflict = peerConflict("aXc", { start: 1, deleteCount: 1, insert: "X" });
  save.mockRejectedValueOnce(conflict);
  const { qc, editor } = await openEditor();
  fireEvent.change(editor(), { target: { value: "aYc" } });
  await act(async () => {
    qc.setQueryData(["notes", "n"], conflict.note);
    await vi.advanceTimersByTimeAsync(1600);
  });

  expect(save).toHaveBeenCalledTimes(1);
  expect(editor().value).toBe("aYc");
  expect(qc.getQueryData<Note>(["notes", "n"])?.content).toBe("aXc");
  expect(showToast).toHaveBeenCalledWith(
    expect.objectContaining({
      message: "This note changed elsewhere. Copy your edits before refreshing.",
    }),
  );
  expect(setSaveStatus).toHaveBeenCalledWith("failed");
});
