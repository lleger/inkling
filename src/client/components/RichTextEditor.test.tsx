import { describe, it, expect, vi, afterEach } from "vitest";
import { render as rtlRender, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { RichTextEditor } from "./RichTextEditor";
import { RichTextPreview } from "./RichTextPreview";
import { makeQueryWrapper } from "../hooks/test-utils";

afterEach(cleanup);

// The editor uses TanStack Query (wiki-link picker fetches notes list);
// wrap every test render so useQuery has a client available.
function render(ui: React.ReactElement) {
  const { Wrapper } = makeQueryWrapper();
  return rtlRender(ui, { wrapper: Wrapper });
}

describe("RichTextEditor", () => {
  it("opens a tagged note without focusing or emitting a formatting-only edit", async () => {
    const onChange = vi.fn();
    const { container } = render(
      <RichTextEditor
        initialContent={"# A trip\n\n#travel\n\nPacking"}
        autoFocus={false}
        onChange={onChange}
      />,
    );
    await waitFor(
      () => expect(container.querySelector("[data-rich-text-enhancements-ready]")).toBeTruthy(),
      { timeout: 3000 },
    );
    expect(document.activeElement).not.toBe(container.querySelector("[contenteditable]"));
    expect(onChange).not.toHaveBeenCalled();
  });
  it("renders with editor-rich class", () => {
    const { container } = render(<RichTextEditor initialContent="" onChange={vi.fn()} />);
    expect(container.querySelector(".editor-rich")).toBeTruthy();
  });

  it("renders contenteditable element", () => {
    const { container } = render(<RichTextEditor initialContent="" onChange={vi.fn()} />);
    const editable = container.querySelector("[contenteditable]");
    expect(editable).toBeTruthy();
    expect(editable?.getAttribute("contenteditable")).toBe("true");
  });

  it("renders heading from markdown", async () => {
    const { container } = render(<RichTextEditor initialContent="# Hello" onChange={vi.fn()} />);
    await waitFor(() => {
      const h1 = container.querySelector(".editor-heading-h1");
      expect(h1).toBeTruthy();
      expect(h1?.textContent).toBe("Hello");
    });
  });

  it("renders list items from markdown", async () => {
    const { container } = render(
      <RichTextEditor initialContent={"- item one\n- item two"} onChange={vi.fn()} />,
    );
    await waitFor(() => {
      const items = container.querySelectorAll(".editor-listitem");
      expect(items.length).toBeGreaterThanOrEqual(2);
    });
  });

  it("toggles checklist items from the visual checkbox hit zone", async () => {
    const { container } = render(<RichTextEditor initialContent="- [ ] task" onChange={vi.fn()} />);

    await waitFor(() => {
      expect(container.querySelector('[role="checkbox"]')).toBeTruthy();
    });

    const checkbox = container.querySelector('[role="checkbox"]');
    expect(checkbox?.getAttribute("aria-checked")).toBe("false");

    await waitFor(() => {
      expect(container.querySelector('[data-rich-text-enhancements-ready="true"]')).toBeTruthy();
    });

    fireEvent.click(checkbox!, { clientX: 40, pageX: 40 });
    expect(checkbox?.getAttribute("aria-checked")).toBe("false");

    fireEvent.click(checkbox!, { clientX: 10, pageX: 10 });

    await waitFor(() => {
      expect(checkbox?.getAttribute("aria-checked")).toBe("true");
    });
  });

  it("shows placeholder when empty", () => {
    const { container } = render(<RichTextEditor initialContent="" onChange={vi.fn()} />);
    expect(container.querySelector(".editor-placeholder")).toBeTruthy();
  });

  it("respects autoFocus=false", () => {
    const { container } = render(
      <RichTextEditor initialContent="" onChange={vi.fn()} autoFocus={false} />,
    );
    expect(container.querySelector(".editor-rich")).toBeTruthy();
  });

  it("can enable markdown copy by default", () => {
    const { container } = render(
      <RichTextEditor
        initialContent="**copy me**"
        onChange={vi.fn()}
        autoFocus={false}
        copyMarkdownByDefault
      />,
    );

    expect(container.querySelector(".editor-rich")).toBeTruthy();
  });

  it("converts pasted markdown into rich text", async () => {
    const { container } = render(
      <RichTextEditor initialContent="" onChange={vi.fn()} autoFocus={false} />,
    );

    const editable = container.querySelector("[contenteditable]");
    expect(editable).toBeTruthy();

    await waitFor(() => {
      expect(container.querySelector('[data-rich-text-enhancements-ready="true"]')).toBeTruthy();
    });

    fireEvent.paste(editable!, {
      clipboardData: {
        getData: (type: string) =>
          type === "text/plain" ? "# Pasted heading\n\n- item one\n- item two" : "",
      },
    });

    await waitFor(() => {
      expect(container.querySelector(".editor-heading-h1")?.textContent).toBe("Pasted heading");
      expect(container.querySelectorAll(".editor-listitem")).toHaveLength(2);
    });
  });
});

describe("RichTextPreview", () => {
  it("renders as read-only", () => {
    const { container } = render(<RichTextPreview content="" />);
    const editable = container.querySelector("[contenteditable]");
    expect(editable?.getAttribute("contenteditable")).toBe("false");
  });

  it("renders heading from markdown", async () => {
    const { container } = render(<RichTextPreview content="# Preview Title" />);
    await waitFor(() => {
      const h1 = container.querySelector(".editor-heading-h1");
      expect(h1).toBeTruthy();
      expect(h1?.textContent).toBe("Preview Title");
    });
  });

  it("updates when content prop changes", async () => {
    const { container, rerender } = render(<RichTextPreview content="# First" />);
    await waitFor(() => {
      expect(container.querySelector(".editor-heading-h1")?.textContent).toBe("First");
    });

    rerender(<RichTextPreview content="# Second" />);
    await waitFor(() => {
      expect(container.querySelector(".editor-heading-h1")?.textContent).toBe("Second");
    });
  });

  it("renders list items", async () => {
    const { container } = render(<RichTextPreview content={"- a\n- b\n- c"} />);
    await waitFor(() => {
      const items = container.querySelectorAll(".editor-listitem");
      expect(items.length).toBe(3);
    });
  });
});
