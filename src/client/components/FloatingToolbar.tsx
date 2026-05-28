import { useEffect, useLayoutEffect, useState, useCallback, useRef } from "react";
import { Toolbar } from "@base-ui/react/toolbar";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import {
  $getSelection,
  $isRangeSelection,
  FORMAT_TEXT_COMMAND,
  type TextFormatType,
} from "lexical";
import { $isHeadingNode } from "@lexical/rich-text";
import {
  Bold,
  Italic,
  Strikethrough,
  Code,
  Link,
  Heading1,
  Heading2,
  Heading3,
  Quote,
  List,
  ListOrdered,
  ListChecks,
} from "lucide-react";
import { $isLinkNode, TOGGLE_LINK_COMMAND } from "@lexical/link";
import {
  $isListNode,
  INSERT_UNORDERED_LIST_COMMAND,
  INSERT_ORDERED_LIST_COMMAND,
  INSERT_CHECK_LIST_COMMAND,
  REMOVE_LIST_COMMAND,
} from "@lexical/list";
import { $setBlocksType } from "@lexical/selection";
import { $createHeadingNode, $createQuoteNode } from "@lexical/rich-text";
import { $createParagraphNode } from "lexical";
import { cx } from "../lib/cx";
import { Tooltip } from "./ui/Tooltip";

interface ToolbarButton {
  icon: React.ReactNode;
  title: string;
  action: () => void;
  isActive: boolean;
}

const VIEWPORT_MARGIN = 8;

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

export function FloatingToolbar() {
  const [editor] = useLexicalComposerContext();
  const [show, setShow] = useState(false);
  const [anchorPosition, setAnchorPosition] = useState({ top: 0, left: 0 });
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const [formats, setFormats] = useState<Set<TextFormatType>>(new Set());
  const [isLink, setIsLink] = useState(false);
  const [blockType, setBlockType] = useState<string>("paragraph");
  const toolbarRef = useRef<HTMLDivElement>(null);

  const updateToolbar = useCallback(() => {
    const selection = $getSelection();
    if (!$isRangeSelection(selection) || selection.isCollapsed()) {
      setShow(false);
      return;
    }

    // Get active formats
    const activeFormats = new Set<TextFormatType>();
    if (selection.hasFormat("bold")) activeFormats.add("bold");
    if (selection.hasFormat("italic")) activeFormats.add("italic");
    if (selection.hasFormat("strikethrough")) activeFormats.add("strikethrough");
    if (selection.hasFormat("code")) activeFormats.add("code");
    setFormats(activeFormats);

    // Check if inside a link
    const node = selection.anchor.getNode();
    const parent = node.getParent();
    setIsLink($isLinkNode(parent) || $isLinkNode(node));

    // Check block type
    const anchorNode = selection.anchor.getNode();
    const topLevelElement =
      anchorNode.getKey() === "root" ? anchorNode : anchorNode.getTopLevelElementOrThrow();
    if ($isHeadingNode(topLevelElement)) {
      setBlockType(topLevelElement.getTag());
    } else if ($isListNode(topLevelElement)) {
      setBlockType(topLevelElement.getListType());
    } else {
      // Check if parent is a list (cursor is in a list item)
      const parentList = topLevelElement.getParent();
      if (parentList && $isListNode(parentList)) {
        setBlockType(parentList.getListType());
      } else {
        setBlockType(topLevelElement.getType());
      }
    }

    // Position the toolbar
    const nativeSelection = window.getSelection();
    if (!nativeSelection || nativeSelection.rangeCount === 0) return;

    const range = nativeSelection.getRangeAt(0);
    const rect = range.getBoundingClientRect();

    setAnchorPosition({
      top: rect.top - 48,
      left: rect.left + rect.width / 2,
    });
    setShow(true);
  }, []);

  useLayoutEffect(() => {
    if (!show) return;

    const toolbar = toolbarRef.current;
    if (!toolbar) return;

    const { offsetWidth, offsetHeight } = toolbar;
    const maxLeft = window.innerWidth - offsetWidth - VIEWPORT_MARGIN;
    const maxTop = window.innerHeight - offsetHeight - VIEWPORT_MARGIN;
    const nextPosition = {
      top: clamp(anchorPosition.top, VIEWPORT_MARGIN, Math.max(VIEWPORT_MARGIN, maxTop)),
      left: clamp(
        anchorPosition.left - offsetWidth / 2,
        VIEWPORT_MARGIN,
        Math.max(VIEWPORT_MARGIN, maxLeft),
      ),
    };

    setPosition((current) => {
      if (current.top === nextPosition.top && current.left === nextPosition.left) {
        return current;
      }
      return nextPosition;
    });
  }, [anchorPosition, show]);

  useEffect(() => {
    return editor.registerUpdateListener(({ editorState }) => {
      editorState.read(() => {
        updateToolbar();
      });
    });
  }, [editor, updateToolbar]);

  // Hide on scroll
  useEffect(() => {
    const hide = () => setShow(false);
    const scrollParent = document.querySelector("[class*='overflow-y']");
    scrollParent?.addEventListener("scroll", hide, { passive: true });
    return () => scrollParent?.removeEventListener("scroll", hide);
  }, []);

  const toggleFormat = useCallback(
    (format: TextFormatType) => {
      editor.dispatchCommand(FORMAT_TEXT_COMMAND, format);
    },
    [editor],
  );

  const toggleLink = useCallback(() => {
    editor.dispatchCommand(TOGGLE_LINK_COMMAND, isLink ? null : "https://");
  }, [editor, isLink]);

  const setHeading = useCallback(
    (tag: "h1" | "h2" | "h3") => {
      editor.update(() => {
        const selection = $getSelection();
        if ($isRangeSelection(selection)) {
          if (blockType === tag) {
            $setBlocksType(selection, () => $createParagraphNode());
          } else {
            $setBlocksType(selection, () => $createHeadingNode(tag));
          }
        }
      });
    },
    [editor, blockType],
  );

  const setQuote = useCallback(() => {
    editor.update(() => {
      const selection = $getSelection();
      if ($isRangeSelection(selection)) {
        if (blockType === "quote") {
          $setBlocksType(selection, () => $createParagraphNode());
        } else {
          $setBlocksType(selection, () => $createQuoteNode());
        }
      }
    });
  }, [editor, blockType]);

  const toggleList = useCallback(
    (type: "bullet" | "number" | "check") => {
      if (blockType === type) {
        editor.dispatchCommand(REMOVE_LIST_COMMAND, undefined);
      } else if (type === "bullet") {
        editor.dispatchCommand(INSERT_UNORDERED_LIST_COMMAND, undefined);
      } else if (type === "number") {
        editor.dispatchCommand(INSERT_ORDERED_LIST_COMMAND, undefined);
      } else {
        editor.dispatchCommand(INSERT_CHECK_LIST_COMMAND, undefined);
      }
    },
    [editor, blockType],
  );

  if (!show) return null;

  const buttons: ToolbarButton[] = [
    {
      icon: <Bold size={14} />,
      title: "Bold",
      action: () => toggleFormat("bold"),
      isActive: formats.has("bold"),
    },
    {
      icon: <Italic size={14} />,
      title: "Italic",
      action: () => toggleFormat("italic"),
      isActive: formats.has("italic"),
    },
    {
      icon: <Strikethrough size={14} />,
      title: "Strikethrough",
      action: () => toggleFormat("strikethrough"),
      isActive: formats.has("strikethrough"),
    },
    {
      icon: <Code size={14} />,
      title: "Code",
      action: () => toggleFormat("code"),
      isActive: formats.has("code"),
    },
    { icon: <Link size={14} />, title: "Link", action: toggleLink, isActive: isLink },
    {
      icon: <Heading1 size={14} />,
      title: "Heading 1",
      action: () => setHeading("h1"),
      isActive: blockType === "h1",
    },
    {
      icon: <Heading2 size={14} />,
      title: "Heading 2",
      action: () => setHeading("h2"),
      isActive: blockType === "h2",
    },
    {
      icon: <Heading3 size={14} />,
      title: "Heading 3",
      action: () => setHeading("h3"),
      isActive: blockType === "h3",
    },
    {
      icon: <Quote size={14} />,
      title: "Quote",
      action: setQuote,
      isActive: blockType === "quote",
    },
    {
      icon: <List size={14} />,
      title: "Bullet list",
      action: () => toggleList("bullet"),
      isActive: blockType === "bullet",
    },
    {
      icon: <ListOrdered size={14} />,
      title: "Numbered list",
      action: () => toggleList("number"),
      isActive: blockType === "number",
    },
    {
      icon: <ListChecks size={14} />,
      title: "Task list",
      action: () => toggleList("check"),
      isActive: blockType === "check",
    },
  ];

  return (
    <Toolbar.Root
      ref={toolbarRef}
      className="fixed z-30 flex max-w-[calc(100vw-1rem)] items-center gap-0.5 overflow-x-auto rounded-lg border border-border bg-surface px-1 py-0.5 shadow-lg animate-[fade-in_0.1s_ease-out]"
      style={{
        top: `${position.top}px`,
        left: `${position.left}px`,
      }}
      onMouseDown={(e) => e.preventDefault()}
    >
      {buttons.map((btn, i) => (
        <span key={btn.title} className="contents">
          {(i === 5 || i === 9) && <Toolbar.Separator className="mx-0.5 h-4 w-px bg-border" />}
          <Tooltip label={btn.title}>
            <Toolbar.Button
              onClick={btn.action}
              aria-label={btn.title}
              aria-pressed={btn.isActive}
              className={cx(
                "flex size-7 items-center justify-center rounded-md transition-colors",
                btn.isActive
                  ? "text-accent bg-accent/10"
                  : "text-text-secondary hover:bg-surface-hover hover:text-text",
              )}
            >
              {btn.icon}
            </Toolbar.Button>
          </Tooltip>
        </span>
      ))}
    </Toolbar.Root>
  );
}
