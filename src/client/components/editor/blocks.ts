import {
  $createParagraphNode,
  $getSelection,
  $isRangeSelection,
  type LexicalEditor,
} from "lexical";
import { $createHeadingNode, $createQuoteNode, $isHeadingNode } from "@lexical/rich-text";
import { $createCodeNode } from "@lexical/code";
import {
  $isListNode,
  INSERT_CHECK_LIST_COMMAND,
  INSERT_ORDERED_LIST_COMMAND,
  INSERT_UNORDERED_LIST_COMMAND,
  REMOVE_LIST_COMMAND,
} from "@lexical/list";
import { $setBlocksType } from "@lexical/selection";

export const blocks = [
  ["paragraph", "Text", ""],
  ["h1", "Heading 1", "#"],
  ["h2", "Heading 2", "##"],
  ["h3", "Heading 3", "###"],
  ["quote", "Quote", ">"],
  ["bullet", "Bullet list", "-"],
  ["number", "Numbered list", "1."],
  ["check", "Checklist", "- [ ]"],
  ["code", "Code block", "```"],
];
export const commands = [
  ...blocks.slice(1),
  ["divider", "Divider", "---"],
  ["table", "Table", ""],
  ["note", "Link to note", "[["],
  ["attachment", "Attachment", ""],
  ["date", "Today's date", ""],
];

export function blockType() {
  const s = $getSelection();
  if (!$isRangeSelection(s)) return "";
  const n = s.anchor.getNode().getTopLevelElement();
  return $isHeadingNode(n) ? n.getTag() : $isListNode(n) ? n.getListType() : n?.getType();
}

export function turnInto(editor: LexicalEditor, type: string) {
  if (type === "bullet" || type === "number" || type === "check") {
    editor.dispatchCommand(
      type === "check"
        ? INSERT_CHECK_LIST_COMMAND
        : type === "number"
          ? INSERT_ORDERED_LIST_COMMAND
          : INSERT_UNORDERED_LIST_COMMAND,
      undefined,
    );
    return;
  }
  if (["bullet", "number", "check"].includes(blockType() ?? ""))
    editor.dispatchCommand(REMOVE_LIST_COMMAND, undefined);
  const s = $getSelection();
  if (!$isRangeSelection(s)) return;
  $setBlocksType(s, () =>
    type === "code"
      ? $createCodeNode()
      : type === "quote"
        ? $createQuoteNode()
        : type === "h1" || type === "h2" || type === "h3"
          ? $createHeadingNode(type)
          : $createParagraphNode(),
  );
}
