import { $createWikiLinkNode, WikiLinkNode } from "../WikiLinkNode";
import { describe, it, expect } from "vitest";
import { createEditor, $getRoot, $createParagraphNode, $createTextNode } from "lexical";
import { TableCellNode, TableNode, TableRowNode } from "@lexical/table";
import { HeadingNode } from "@lexical/rich-text";
import { LinkNode } from "@lexical/link";
import { $convertFromMarkdownString, $convertToMarkdownString } from "@lexical/markdown";
import { TRANSFORMERS } from "../../lib/markdown-transformers";
import { safeLink } from "../../lib/safe-link";
import { insertGrid } from "./TableTools";
import { turnInto, blockType } from "./blocks";
import { markdownFromNodes, getSelectedMarkdown } from "./plugins/CopyAsMarkdownPlugin";

function makeEditor() {
  return createEditor({
    nodes: [WikiLinkNode, HeadingNode, LinkNode, TableNode, TableCellNode, TableRowNode],
    onError(error) {
      throw error;
    },
  });
}
describe("Rich editor commands", () => {
  it.each(["**Example**", "_Plan_", "Q[A] & B", "`code`", "~~done~~"])(
    "preserves a wiki link titled %s after reload",
    (title) => {
      const editor = makeEditor();
      editor.update(
        () => {
          $getRoot().append($createParagraphNode().append($createWikiLinkNode("ab12", title)));
          const md = $convertToMarkdownString(TRANSFORMERS);
          $convertFromMarkdownString(md, TRANSFORMERS);
          const links = $getRoot().getChildren()[0].getTextContent();
          expect(links).toBe(title);
          expect($convertToMarkdownString(TRANSFORMERS)).toBe(md);
          expect($getRoot().getFirstDescendant()).toBeInstanceOf(WikiLinkNode);
        },
        { discrete: true },
      );
    },
  );
  it("round-trips inline formatting, escaped pipes and links in table cells", () => {
    const editor = makeEditor();
    const input = "| **Name** | Value |\n| --- | --- |\n| A \\| B | [link](https://example.org) |";
    editor.update(
      () => {
        $convertFromMarkdownString(input, TRANSFORMERS);
        expect($convertToMarkdownString(TRANSFORMERS)).toBe(input);
      },
      { discrete: true },
    );
  });
  it("replaces an empty paragraph with a grid and keeps an exit paragraph", () => {
    const editor = makeEditor();
    editor.update(
      () => {
        $getRoot().append($createParagraphNode()).selectStart();
        const table = insertGrid(3, 2);
        expect(table?.getChildrenSize()).toBe(3);
        expect(table?.getNextSibling()?.getType()).toBe("paragraph");
        expect($convertToMarkdownString(TRANSFORMERS).trim()).toBe(
          "|  |  |\n| --- | --- |\n|  |  |\n|  |  |",
        );
      },
      { discrete: true },
    );
  });
  it("preserves inline emphasis when copying a selection and moving a heading", () => {
    const editor = makeEditor();
    editor.update(
      () => {
        const text = $createTextNode("One two").toggleFormat("bold");
        $getRoot().append($createParagraphNode().append(text));
        text.select(0, 3);
        expect(getSelectedMarkdown(editor)).toBe("**One**");
        turnInto(editor, "h2");
        expect(blockType()).toBe("h2");
      },
      { discrete: true },
    );
    expect(markdownFromNodes(editor.getEditorState().toJSON().root.children)).toBe(
      "## **One two**",
    );
  });
  it.each(["javascript:alert(1)", "data:text/html,foo", "not a URL", "https://bad host"])(
    "rejects %s",
    (input) => expect(safeLink(input)).toBeNull(),
  );
  it("keeps safe URL text intact", () =>
    expect(safeLink(" https://example.org/path ")).toBe("https://example.org/path"));
});
