import { describe, expect, it } from "vitest";
import {
  applyMarkdownOp,
  applyMarkdownOps,
  diffMarkdownOp,
  transformMarkdownOp,
} from "./markdown-ops";

describe("markdown ops", () => {
  it("returns null for identical content", () => {
    expect(diffMarkdownOp("same", "same")).toBeNull();
  });

  it("diffs an insertion", () => {
    const op = diffMarkdownOp("hello", "hello world");
    expect(op).toEqual({ start: 5, deleteCount: 0, insert: " world" });
    expect(applyMarkdownOp("hello", op!)).toBe("hello world");
  });

  it("diffs a deletion", () => {
    const op = diffMarkdownOp("hello world", "hello");
    expect(op).toEqual({ start: 5, deleteCount: 6, insert: "" });
    expect(applyMarkdownOp("hello world", op!)).toBe("hello");
  });

  it("diffs a replacement", () => {
    const op = diffMarkdownOp("# Old\n\nbody", "# New\n\nbody");
    expect(op).toEqual({ start: 2, deleteCount: 3, insert: "New" });
    expect(applyMarkdownOp("# Old\n\nbody", op!)).toBe("# New\n\nbody");
  });

  it("applies multiple ops in order", () => {
    expect(
      applyMarkdownOps("abc", [
        { start: 1, deleteCount: 1, insert: "B" },
        { start: 3, deleteCount: 0, insert: "d" },
      ]),
    ).toBe("aBcd");
  });

  it("rejects out-of-range ops", () => {
    expect(() => applyMarkdownOp("abc", { start: 4, deleteCount: 0, insert: "x" })).toThrow(
      "Invalid markdown op start",
    );
  });

  it("rebases local ops after remote insertions", () => {
    const local = { start: 3, deleteCount: 0, insert: "!" };
    const remote = { start: 0, deleteCount: 0, insert: "Say " };

    expect(transformMarkdownOp(local, remote)).toEqual({ start: 7, deleteCount: 0, insert: "!" });
  });

  it("leaves local ops before remote changes unchanged", () => {
    const local = { start: 0, deleteCount: 1, insert: "H" };
    const remote = { start: 5, deleteCount: 0, insert: " world" };

    expect(transformMarkdownOp(local, remote)).toEqual(local);
  });

  it("does not auto-merge overlapping ops", () => {
    const local = { start: 1, deleteCount: 2, insert: "X" };
    const remote = { start: 2, deleteCount: 1, insert: "Y" };

    expect(transformMarkdownOp(local, remote)).toBeNull();
  });
});
