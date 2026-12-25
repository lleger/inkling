import { useEffect } from "react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { $createCodeNode, $isCodeNode } from "@lexical/code";
import { $isLinkNode } from "@lexical/link";
import { $createListItemNode, $createListNode } from "@lexical/list";
import { $createHorizontalRuleNode } from "@lexical/react/LexicalHorizontalRuleNode";
import {
  $addUpdateTag,
  $createParagraphNode,
  $createTextNode,
  $getSelection,
  $isParagraphNode,
  $isRangeSelection,
  $isTextNode,
  COMMAND_PRIORITY_HIGH,
  KEY_DOWN_COMMAND,
} from "lexical";
import { getSmartReplacement } from "../../../lib/smart-typography";

export function SmartTypographyPlugin({ enabled = true }: { enabled?: boolean }) {
  const [editor] = useLexicalComposerContext();
  useEffect(() => {
    let revert: (() => boolean) | undefined;
    const reset = () => {
      revert = undefined;
    };
    const root = editor.getRootElement();
    root?.addEventListener("pointerdown", reset);
    root?.addEventListener("blur", reset);
    const unregister = editor.registerCommand(
      KEY_DOWN_COMMAND,
      (event) => {
        const undo = revert;
        reset();
        if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return false;
        const selection = $getSelection();
        if (!$isRangeSelection(selection) || !selection.isCollapsed()) return false;
        if (event.key === "Backspace" && undo?.()) {
          event.preventDefault();
          // Do not immediately run Markdown shortcuts on the restored literal.
          $addUpdateTag("historic");
          return true;
        }
        const node = selection.anchor.getNode();
        const parent = node.getParent();
        if (
          $isCodeNode(node) ||
          $isCodeNode(parent) ||
          $isLinkNode(parent) ||
          selection.hasFormat("code")
        )
          return false;
        const text = $isTextNode(node) ? node.getTextContent() : "";
        const offset = $isTextNode(node) ? selection.anchor.offset : 0;
        const before = text.slice(0, offset);
        if (
          $isParagraphNode(parent) &&
          parent.getParent()?.getType() === "root" &&
          parent.getTextContent() === before
        ) {
          const divider = event.key === "-" && (before === "—" || before === "--");
          const fence = /^```([\w+-]*)$/.exec(before);
          const check = /^\[(x| )?\]$/i.test(before);
          if (
            divider ||
            (check && event.key === " ") ||
            (fence && [" ", "Enter"].includes(event.key))
          ) {
            event.preventDefault();
            const literal = divider ? "---" : before + (event.key === " " ? " " : "");
            const block = divider
              ? $createHorizontalRuleNode()
              : check
                ? $createListNode("check").append($createListItemNode(/x/i.test(before)))
                : $createCodeNode(fence?.[1]);
            parent.replace(block);
            const next = divider ? $createParagraphNode() : null;
            if (next) block.insertAfter(next);
            (next ?? block).selectStart();
            revert = () => {
              if (!block.isAttached() || (next ?? block).getTextContent()) return false;
              next?.remove();
              block.replace($createParagraphNode().append($createTextNode(literal))).selectEnd();
              return true;
            };
            return true;
          }
        }
        if (!enabled) return false;
        const replacement = getSmartReplacement(
          event.key,
          before.slice(-1),
          before.slice(-2),
          before,
        );
        if (!replacement) return false;
        event.preventDefault();
        const original = before.slice(offset - replacement.deleteCount) + event.key;
        selection.anchor.offset -= replacement.deleteCount;
        selection.insertText(replacement.char);
        const point = selection.anchor;
        const key = point.key,
          end = point.offset;
        revert = () => {
          const current = $getSelection();
          if (
            !$isRangeSelection(current) ||
            current.anchor.key !== key ||
            current.anchor.offset !== end ||
            current.anchor
              .getNode()
              .getTextContent()
              .slice(end - replacement.char.length, end) !== replacement.char
          )
            return false;
          current.anchor.offset -= replacement.char.length;
          current.insertText(original);
          return true;
        };
        return true;
      },
      COMMAND_PRIORITY_HIGH,
    );
    return () => {
      unregister();
      root?.removeEventListener("pointerdown", reset);
      root?.removeEventListener("blur", reset);
    };
  }, [editor, enabled]);
  return null;
}
