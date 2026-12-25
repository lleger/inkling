import { useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { GripVertical } from "lucide-react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { $getNearestNodeFromDOMNode, $getNodeByKey } from "lexical";
import { EditorActions } from "./EditorActions";

export function BlockHandle({ open }: { open: (key: string, rect: DOMRect) => void }) {
  const [editor] = useLexicalComposerContext();
  const { focusMode } = useContext(EditorActions);
  const [hover, setHover] = useState<{ key: string; rect: DOMRect } | null>(null);
  const drag = useRef("");
  useEffect(() => {
    if (focusMode) return;
    const root = editor.getRootElement();
    if (!root) return;
    function target(e: MouseEvent) {
      if (!(e.target instanceof Element) || !root?.contains(e.target) || e.target === root) return;
      let el = e.target;
      while (el.parentElement && el.parentElement !== root) el = el.parentElement;
      const key = editor.read(() => $getNearestNodeFromDOMNode(el)?.getKey());
      if (key) return { key, rect: el.getBoundingClientRect(), el };
    }
    function hoverBlock(e: MouseEvent) {
      if (drag.current || !(e.target instanceof Element) || e.target.closest(".ink-handle")) return;
      const block = target(e);
      if (block)
        setHover((old) =>
          old?.key === block.key && old.rect.top === block.rect.top ? old : block,
        );
      else
        setHover((old) =>
          old &&
          e.clientX >= old.rect.left - 34 &&
          e.clientX <= old.rect.right &&
          e.clientY >= old.rect.top - 5 &&
          e.clientY <= old.rect.bottom
            ? old
            : null,
        );
    }
    let marker: Element | undefined;
    function clear() {
      marker?.removeAttribute("data-drop-side");
      marker = undefined;
    }
    function finish() {
      drag.current = "";
      clear();
      setHover(null);
    }
    function move(e: DragEvent) {
      if (!drag.current) return;
      e.preventDefault();
      e.stopPropagation();
      clear();
      const block = target(e);
      if (!block || block.key === drag.current) return;
      const before = e.clientY < block.rect.top + block.rect.height / 2;
      if (e.type === "dragover") {
        marker = block.el;
        marker.setAttribute("data-drop-side", before ? "before" : "after");
        return;
      }
      const from = drag.current;
      editor.update(() => {
        const source = $getNodeByKey(from),
          dest = $getNodeByKey(block.key);
        if (!source || !dest) return;
        if (before) dest.insertBefore(source);
        else dest.insertAfter(source);
      });
      finish();
    }
    function hide(event: Event) {
      if (
        event.type === "scroll" &&
        event.target instanceof Element &&
        !event.target.contains(root)
      )
        return;
      setHover(null);
    }
    // The deferred menu can mount after the pointer is already over a paragraph.
    const current = Array.from(root.children).find((el) => el.matches(":hover"));
    if (current) {
      const key = editor.read(() => $getNearestNodeFromDOMNode(current)?.getKey());
      if (key) setHover({ key, rect: current.getBoundingClientRect() });
    }
    document.addEventListener("mousemove", hoverBlock);
    root.addEventListener("keydown", hide);
    window.addEventListener("scroll", hide, true);
    root.addEventListener("dragover", move, true);
    root.addEventListener("drop", move, true);
    document.addEventListener("dragend", finish);
    return () => {
      clear();
      document.removeEventListener("mousemove", hoverBlock);
      root.removeEventListener("keydown", hide);
      window.removeEventListener("scroll", hide, true);
      root.removeEventListener("dragover", move, true);
      root.removeEventListener("drop", move, true);
      document.removeEventListener("dragend", finish);
    };
  }, [editor, focusMode]);
  if (!hover || focusMode) return null;
  return createPortal(
    <button
      className="ink-handle fixed z-30 hidden h-7 w-7 cursor-grab items-center justify-center rounded-md text-text-muted hover:bg-surface-hover sm:flex"
      title="Block actions"
      style={{ left: hover.rect.left - 29, top: hover.rect.top }}
      draggable
      onDragStart={(e) => {
        drag.current = hover.key;
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("application/x-inkling-block", hover.key);
      }}
      onClick={() => open(hover.key, hover.rect)}
    >
      <GripVertical size={16} />
    </button>,
    document.body,
  );
}
