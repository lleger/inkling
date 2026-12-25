import { Tooltip } from "./ui/Tooltip";
import { useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import {
  $createParagraphNode,
  $getRoot,
  $getSelection,
  $isRangeSelection,
  $isTextNode,
  $setSelection,
  $getNearestNodeFromDOMNode,
  $getNodeByKey,
  $parseSerializedNode,
  $isElementNode,
  $isParagraphNode,
  FORMAT_TEXT_COMMAND,
  type RangeSelection,
} from "lexical";
import { $isLinkNode, $toggleLink } from "@lexical/link";
import { $createHorizontalRuleNode } from "@lexical/react/LexicalHorizontalRuleNode";
import { Bold, Italic, Strikethrough, Code, Link, Ellipsis, ChevronDown } from "lucide-react";
import { EditorActions } from "./editor/EditorActions";
import { blocks, commands, blockType, turnInto } from "./editor/blocks";
import { safeLink } from "../lib/safe-link";
import { GridPicker, TableTools, insertGrid } from "./editor/TableTools";
import { BlockHandle } from "./editor/BlockHandle";
import { NotePicker, useTransfer } from "./editor/NotePicker";
import { getSelectedMarkdown, markdownFromNodes } from "./editor/plugins/CopyAsMarkdownPlugin";
import { emitToast } from "../context/UIContext";

type Panel = "toolbar" | "types" | "more" | "link" | "edit" | "slash" | "grid" | "block" | "move";
type Menu = {
  panel: Panel;
  rect: DOMRect;
  selection?: RangeSelection;
  key?: string;
  type?: string;
  url?: string;
  query?: string;
};
const marks = [
  ["bold", Bold],
  ["italic", Italic],
  ["strikethrough", Strikethrough],
  ["code", Code],
] as const;
function copy(text: string) {
  void navigator.clipboard.writeText(text).then(
    () => emitToast({ message: "Copied" }),
    () => emitToast({ message: "Couldn’t copy" }),
  );
}

export function FloatingToolbar() {
  const [editor] = useLexicalComposerContext();
  const actions = useContext(EditorActions);
  const transfer = useTransfer();
  const [menu, setMenu] = useState<Menu | null>(null);
  const [active, setActive] = useState(0);
  const popup = useRef<HTMLDivElement>(null);
  const close = () => setMenu(null);
  const options = commands.filter(
    ([id, label]) =>
      (id + " " + label).toLowerCase().includes(menu?.query ?? "") &&
      (id !== "attachment" || actions.noteId),
  );
  const panel = menu?.panel;

  useEffect(() => {
    const root = editor.getRootElement();
    const off = editor.registerUpdateListener(({ editorState }) =>
      editorState.read(() => {
        const s = $getSelection();
        const native = window.getSelection();
        if (!$isRangeSelection(s) || !native?.rangeCount || !root?.contains(native.anchorNode)) {
          setMenu((m) => (m?.panel === "toolbar" || m?.panel === "slash" ? null : m));
          return;
        }
        const range = native.getRangeAt(0);
        if (!s.isCollapsed()) {
          const rect = range.getBoundingClientRect?.();
          if (!rect) return;
          const type = blockType();
          const parent = s.anchor.getNode().getParent();
          const url = $isLinkNode(parent) ? parent.getURL() : undefined;
          setMenu((m) =>
            m && m.panel !== "toolbar" && m.panel !== "slash"
              ? m
              : { panel: "toolbar", rect, selection: s.clone(), type, url },
          );
          return;
        }
        const node = s.anchor.getNode();
        const p = node.getParent();
        const text = node.getTextContent();
        if (
          $isTextNode(node) &&
          $isParagraphNode(p) &&
          p.getParent() === $getRoot() &&
          !node.hasFormat("code") &&
          text.startsWith("/") &&
          p.getChildrenSize() === 1 &&
          s.anchor.offset === text.length &&
          /^\/[\w ]*$/.test(text)
        ) {
          const rect = range.getBoundingClientRect?.();
          if (!rect) return;
          const query = text.slice(1).toLowerCase();
          setMenu({ panel: "slash", query, selection: s.clone(), rect });
          setActive(0);
        } else setMenu((m) => (m?.panel === "toolbar" || m?.panel === "slash" ? null : m));
      }),
    );
    function click(e: MouseEvent) {
      if (e.metaKey || e.ctrlKey || !(e.target instanceof Element)) return;
      const link = e.target.closest("a");
      if (!link) return;
      editor.read(() => {
        const node = $getNearestNodeFromDOMNode(link);
        if (!$isLinkNode(node)) return;
        e.preventDefault();
        setMenu({
          panel: "link",
          key: node.getKey(),
          url: node.getURL(),
          rect: link.getBoundingClientRect(),
        });
      });
    }
    function outside(e: Event) {
      if (e.target instanceof Node && popup.current?.contains(e.target)) return;
      close();
    }
    root?.addEventListener("click", click);
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("scroll", outside, true);
    window.addEventListener("resize", outside);
    return () => {
      off();
      root?.removeEventListener("click", click);
      document.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("scroll", outside, true);
      window.removeEventListener("resize", outside);
    };
  }, [editor]);

  useLayoutEffect(() => {
    const el = popup.current;
    if (!el || !menu) return;
    const { rect } = menu;
    const above = rect.top - el.offsetHeight - 8;
    const below = rect.bottom + 6;
    const y =
      panel === "block"
        ? rect.top
        : panel === "toolbar" && above > 6
          ? above
          : below + el.offsetHeight > innerHeight && above > 6
            ? above
            : below;
    const x = rect.left + (panel === "toolbar" ? (rect.width - el.offsetWidth) / 2 : 0);
    el.style.left = Math.max(6, Math.min(innerWidth - el.offsetWidth - 6, x)) + "px";
    el.style.top = Math.max(6, Math.min(innerHeight - el.offsetHeight - 6, y)) + "px";
  }, [menu, panel]);

  function change(next: Panel) {
    if (menu) setMenu({ ...menu, panel: next });
  }
  function run(fn: (s: RangeSelection) => void) {
    const saved = menu?.selection;
    if (!saved) return;
    close();
    editor.update(() => {
      const s = saved.clone();
      $setSelection(s);
      fn(s);
    });
  }
  function slash(id: string, rows = 3, cols = 3) {
    if (id === "table" && panel !== "grid") {
      change("grid");
      return;
    }
    run((s) => {
      const p = s.anchor.getNode().getParent();
      if (!$isParagraphNode(p) || !p.getTextContent().startsWith("/")) return;
      p.clear().selectStart();
      if (id === "table") insertGrid(rows, cols);
      else if (id === "date")
        $getSelection()?.insertText(
          new Date().toLocaleDateString(undefined, { dateStyle: "long" }),
        );
      else if (id === "note") $getSelection()?.insertText("[[");
      else if (id === "divider") {
        p.insertBefore($createHorizontalRuleNode());
        p.selectStart();
      } else if (id !== "attachment") turnInto(editor, id);
    });
    if (id === "attachment") actions.attach();
  }

  useEffect(() => {
    if (!menu || (panel === "slash" && !options.length)) return;
    function key(e: KeyboardEvent) {
      if (
        e.isComposing ||
        (e.target instanceof Node &&
          !popup.current?.contains(e.target) &&
          !editor.getRootElement()?.contains(e.target))
      )
        return;
      if (
        e.target instanceof Node &&
        editor.getRootElement()?.contains(e.target) &&
        panel !== "slash" &&
        panel !== "toolbar" &&
        e.key !== "Escape" &&
        !(panel === "grid" && e.key === "Enter")
      ) {
        close();
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close();
        if (panel === "edit" || panel === "move") editor.focus();
        return;
      }
      if (panel === "grid" && e.key === "Enter" && !popup.current?.contains(e.target as Node)) {
        e.preventDefault();
        e.stopPropagation();
        slash("table");
        return;
      }
      if (
        panel !== "slash" ||
        !options.length ||
        !["ArrowDown", "ArrowUp", "Enter", "Tab"].includes(e.key)
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Enter" || e.key === "Tab") slash(options[active]?.[0] ?? options[0][0]);
      else {
        const i = (active + (e.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
        setActive(i);
        popup.current?.querySelectorAll("button")[i]?.scrollIntoView({ block: "nearest" });
      }
    }
    document.addEventListener("keydown", key, true);
    return () => document.removeEventListener("keydown", key, true);
  });
  function blockJSON() {
    return editor.read(() => {
      const node = $getNodeByKey(menu?.key ?? "");
      return node
        ? editor.getEditorState().toJSON().root.children[node.getIndexWithinParent()]
        : null;
    });
  }
  function move(id: string) {
    const json = blockJSON();
    close();
    if (json && menu?.key) void transfer(markdownFromNodes([json]), menu.key, id);
  }
  function selected(extract: boolean) {
    let md: string | null = null;
    // Lexical's clipboard serializer clones nodes and needs a writable context.
    editor.update(
      () => {
        md = getSelectedMarkdown(editor);
      },
      { discrete: true },
    );
    close();
    if (!md || !menu?.selection) return;
    if (extract) void transfer(md, menu.selection);
    else copy(md);
  }
  function unlink() {
    if (!menu?.key) return;
    editor.update(() => {
      const link = $getNodeByKey(menu.key!);
      if (!$isLinkNode(link)) return;
      link.select(0, link.getChildrenSize());
      $toggleLink(null);
      close();
    });
  }
  return (
    <>
      <TableTools />
      <BlockHandle
        open={(key, rect) => {
          const type = editor.read(() => $getNodeByKey(key)?.getType());
          setMenu({ panel: "block", key, rect, type });
        }}
      />
      {menu &&
        (panel !== "slash" || options.length > 0) &&
        createPortal(
          <div
            role="toolbar"
            aria-label="Editor actions"
            ref={popup}
            className={"ink-menu " + (panel === "toolbar" ? "ink-toolbar" : "")}
            onMouseDown={(e) => {
              if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
            }}
          >
            {panel === "toolbar" && (
              <>
                <button title="Turn into" onClick={() => change("types")}>
                  {blocks.find(([id]) => id === menu.type)?.[1] ?? "Text"}
                  <ChevronDown size={12} />
                </button>
                {marks.map(([format, Icon]) => (
                  <Tooltip key={format} label={format[0].toUpperCase() + format.slice(1)}>
                    <button
                      aria-pressed={menu.selection?.hasFormat(format)}
                      aria-label={format[0].toUpperCase() + format.slice(1)}
                      onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, format)}
                    >
                      <Icon size={15} />
                    </button>
                  </Tooltip>
                ))}
                <button title="Link" aria-pressed={!!menu.url} onClick={() => change("edit")}>
                  <Link size={15} />
                </button>
                <button title="More actions" onClick={() => change("more")}>
                  <Ellipsis size={16} />
                </button>
              </>
            )}
            {(panel === "types" || panel === "slash") &&
              (panel === "types" ? blocks : options).map(([id, label, hint], i) => (
                <button
                  key={id}
                  data-active={panel === "slash" ? active === i : id === menu.type}
                  onMouseMove={() => setActive(i)}
                  onClick={() => (panel === "slash" ? slash(id) : run(() => turnInto(editor, id)))}
                >
                  {label}
                  <kbd>{hint}</kbd>
                </button>
              ))}
            {panel === "more" && (
              <>
                <button onClick={() => selected(false)}>Copy as Markdown</button>
                <button onClick={() => change("edit")}>Link to note</button>
                <button onClick={() => selected(true)}>Extract selection to new note</button>
                <button
                  onClick={() =>
                    run((s) => {
                      for (const n of s.extract()) if ($isTextNode(n)) n.setFormat(0).setStyle("");
                      s.format = 0;
                    })
                  }
                >
                  Clear formatting
                </button>
              </>
            )}
            {panel === "link" && menu.url && (
              <>
                {safeLink(menu.url) && (
                  <a
                    className="block max-w-64 truncate px-2 py-1 text-accent"
                    href={menu.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {menu.url}
                  </a>
                )}
                <button
                  onClick={() => {
                    copy(menu.url!);
                    close();
                  }}
                >
                  Copy link
                </button>
                <button onClick={() => change("edit")}>Edit link</button>
                <button onClick={() => unlink()}>Unlink</button>
              </>
            )}
            {panel === "edit" && (
              <NotePicker
                linkKey={menu.key}
                selection={menu.selection}
                url={menu.url}
                close={close}
              />
            )}
            {panel === "move" && <NotePicker move={move} close={close} />}
            {panel === "grid" && <GridPicker choose={(r, c) => slash("table", r, c)} />}
            {panel === "block" && (
              <>
                {menu.type !== "table" && menu.type !== "horizontalrule" && (
                  <button
                    onClick={() =>
                      editor.update(() => {
                        const n = $getNodeByKey(menu.key!);
                        if (!$isElementNode(n) || n.getType() === "table") return;
                        const s = n.select(0, n.getChildrenSize());
                        setMenu({
                          ...menu,
                          panel: "types",
                          selection: s.clone(),
                          type: blockType(),
                        });
                      })
                    }
                  >
                    Turn into
                  </button>
                )}
                <button
                  onClick={() => {
                    const json = blockJSON();
                    if (json)
                      editor.update(() =>
                        $getNodeByKey(menu.key!)?.insertAfter($parseSerializedNode(json)),
                      );
                    close();
                  }}
                >
                  Duplicate
                </button>
                <button onClick={() => change("move")}>Move to note</button>
                <button
                  onClick={() => {
                    const json = blockJSON();
                    if (json) copy(markdownFromNodes([json]));
                    close();
                  }}
                >
                  Copy as Markdown
                </button>
                <button
                  onClick={() => {
                    editor.update(() => {
                      const n = $getNodeByKey(menu.key!);
                      if ($getRoot().getChildrenSize() === 1)
                        n?.replace($createParagraphNode()).selectStart();
                      else n?.remove();
                    });
                    close();
                  }}
                >
                  Delete
                </button>
              </>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
