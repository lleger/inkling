import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { inCollection, NoteList } from "./Workspace";
import type { NoteMeta } from "../types";
vi.mock("../context/UIContext", () => ({ useUI: () => ({ sidebarOpen: true }) }));
afterEach(cleanup);
const note: NoteMeta = {
  id: "1",
  title: "Packing list",
  pinned: 1,
  folder: "Travel/Kyoto",
  tags: '["autumn"]',
  preview: "",
  word_count: 5,
  task_total: 0,
  task_done: 0,
  updated_at: "2026-01-01T00:00:00Z",
  created_at: "2026-01-01T00:00:00Z",
};
it("matches exact tags and folder boundaries including descendants", () => {
  expect(inCollection(note, { kind: "folder", value: "Travel" })).toBe(true);
  expect(inCollection(note, { kind: "folder", value: "Trav" })).toBe(false);
  expect(inCollection(note, { kind: "tag", value: "autumn" })).toBe(true);
  expect(inCollection({ ...note, tags: "{" }, { kind: "tag", value: "autumn" })).toBe(false);
  expect(inCollection(note, { kind: "pinned" })).toBe(true);
});
it("filters previews, opens a match with Enter and clears with Escape", () => {
  const select = vi.fn();
  render(
    <NoteList
      collection={{ kind: "all" }}
      notes={[note, { ...note, id: "2", title: "Design", preview: "Research" }]}
      active="1"
      select={select}
      create={vi.fn()}
      actions={() => []}
      resize={vi.fn()}
      width={300}
      loading={false}
      error={false}
    />,
  );
  expect(screen.getByText("5 words")).toBeTruthy();
  const input = screen.getByLabelText("Filter notes");
  fireEvent.change(input, { target: { value: "research" } });
  expect(screen.queryByText("Packing list")).toBeNull();
  fireEvent.keyDown(input, { key: "Enter" });
  expect(select).toHaveBeenCalledWith("2");
  fireEvent.keyDown(input, { key: "Escape" });
  expect(screen.getByText("Packing list")).toBeTruthy();
});
