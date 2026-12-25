import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { makeQueryWrapper } from "../hooks/test-utils";
import { queryKeys } from "../lib/queries";
import * as api from "../lib/api";
import { ScratchCapture } from "./ScratchCapture";

vi.mock("@tanstack/react-router", () => ({ useBlocker: vi.fn() }));
vi.mock("../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof api>()),
  fetchNote: vi.fn(),
  applyNoteOps: vi.fn(),
  createNote: vi.fn(),
  fetchNotes: vi.fn(),
  moveNoteToFolder: vi.fn(),
}));
const now = new Date();
const note = {
  id: "1",
  title: "Scratch",
  folder: "Scratch",
  content: "# Scratch\n\ntext",
  updated_at: now.toISOString(),
  created_at: now.toISOString(),
  revision: 3,
  user_id: "user",
  preview: "",
  word_count: 1,
  task_done: 0,
  task_total: 0,
  tags: "[]",
  pinned: 0,
  deleted_at: null,
};

function setup(existing: typeof note | null = note) {
  vi.useFakeTimers();
  const { qc, Wrapper } = makeQueryWrapper();
  const notes = existing ? [existing] : [];
  qc.setQueryData(queryKeys.notes, notes);
  if (existing) {
    qc.setQueryData(queryKeys.note(existing.id), existing);
    vi.mocked(api.fetchNote).mockResolvedValue(existing);
  }
  render(<ScratchCapture now={now} notes={notes} />, { wrapper: Wrapper });
  return screen.getByRole("textbox") as HTMLTextAreaElement;
}
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
});
async function tick() {
  await act(() => vi.advanceTimersByTimeAsync(700));
}
it("leaves yesterday’s Scratch untouched on startup", async () => {
  const input = setup({ ...note, updated_at: "2020-01-01T00:00:00Z" });
  await tick();
  expect(input.value).toBe("");
  expect(api.applyNoteOps).not.toHaveBeenCalled();
  expect(api.createNote).not.toHaveBeenCalled();
});
it("checks again before creating a missing scratch note", async () => {
  const input = setup(null);
  await tick();
  expect(api.createNote).not.toHaveBeenCalled();
  vi.mocked(api.fetchNotes).mockResolvedValue([note]);
  vi.mocked(api.fetchNote).mockResolvedValue(note);
  fireEvent.change(input, { target: { value: "new" } });
  await tick();
  expect(api.createNote).not.toHaveBeenCalled();
  expect(input.value).toBe("new");
  expect(screen.getByRole("status").textContent).toContain("changed elsewhere");
});
it("keeps the draft when another tab saved first", async () => {
  const input = setup();
  vi.mocked(api.applyNoteOps).mockRejectedValue(
    new api.NoteOpsConflictError({ ...note, revision: 4 }, []),
  );
  fireEvent.change(input, { target: { value: "local" } });
  await tick();
  expect(api.applyNoteOps).toHaveBeenCalledWith("1", expect.objectContaining({ baseRevision: 3 }));
  expect(input.value).toBe("local");
  expect(screen.getByRole("status").textContent).toContain("changed elsewhere");
});
it("saves typing during a request against the returned revision", async () => {
  const input = setup();
  let finish!: () => void;
  const saved = { ...note, content: note.content + "!", revision: 4 };
  vi.mocked(api.applyNoteOps)
    .mockReturnValueOnce(
      new Promise((resolve) => {
        finish = () => resolve({ note: saved, applied: 1 });
      }),
    )
    .mockResolvedValue({
      note: { ...saved, content: saved.content + "?", revision: 5 },
      applied: 1,
    });
  fireEvent.change(input, { target: { value: "text!" } });
  await tick();
  fireEvent.change(input, { target: { value: "text!?" } });
  await act(async () => finish());
  await tick();
  expect(api.applyNoteOps).toHaveBeenLastCalledWith(
    "1",
    expect.objectContaining({
      baseRevision: 4,
      ops: [{ start: saved.content.length, deleteCount: 0, insert: "?" }],
    }),
  );
});
it("creates Scratch directly in its folder on the first edit", async () => {
  const input = setup(null);
  vi.mocked(api.fetchNotes).mockResolvedValue([]);
  vi.mocked(api.createNote).mockResolvedValue(note);
  fireEvent.change(input, { target: { value: "text" } });
  await tick();
  expect(api.createNote).toHaveBeenCalledWith({
    title: "Scratch",
    folder: "Scratch",
    content: note.content,
  });
});
