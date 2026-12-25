import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import {
  $createParagraphNode,
  $createTextNode,
  $getNearestNodeFromDOMNode,
  $getNodeByKey,
  $getSelection,
  $isParagraphNode,
  $isRangeSelection,
  COMMAND_PRIORITY_CRITICAL,
  KEY_DOWN_COMMAND,
  PASTE_COMMAND,
} from "lexical";
import {
  $createTableNodeWithDimensions,
  $getTableCellNodeFromLexicalNode,
  $isTableCellNode,
  $isTableNode,
  $isTableRowNode,
  $createTableCellNode,
  $createTableRowNode,
  TableCellHeaderStates,
  type TableCellNode,
  type TableNode,
} from "@lexical/table";
import { $isCodeNode } from "@lexical/code";

function newCell(header = false) {
  return $createTableCellNode(
    header ? TableCellHeaderStates.ROW : TableCellHeaderStates.NO_STATUS,
  ).append($createParagraphNode());
}
function addRow(table: TableNode, index: number) {
  const row = $createTableRowNode();
  const first = table.getFirstChild();
  if ($isTableRowNode(first))
    for (let i = 0; i < first.getChildrenSize(); i++) row.append(newCell());
  table.splice(index, 0, [row]);
  return row;
}
function addColumn(table: TableNode, index: number) {
  table.getChildren().forEach((row, i) => {
    if ($isTableRowNode(row)) row.splice(index, 0, [newCell(!i)]);
  });
}

export function insertGrid(rows: number, cols: number) {
  const s = $getSelection();
  if (!$isRangeSelection(s)) return;
  const block = s.anchor.getNode().getTopLevelElement();
  const table = $createTableNodeWithDimensions(rows, cols, { rows: true, columns: false });
  if ($isParagraphNode(block) && block.isEmpty()) block.replace(table);
  else if (block) block.insertAfter(table);
  else s.insertNodes([table]);
  if (!table.getNextSibling()) table.insertAfter($createParagraphNode());
  table.selectStart();
  return table;
}

function pasteGrid(text: string, cell: TableCellNode | null) {
  const rows = text
    .replace(/\r\n?/g, "\n")
    .replace(/\n$/, "")
    .split("\n")
    .map((row) => row.split("\t"));
  const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
  const startRow = cell?.getParent()?.getIndexWithinParent() ?? 0;
  const startCol = cell?.getIndexWithinParent() ?? 0;
  const table = cell ? cell.getParent()?.getParent() : insertGrid(rows.length, width);
  if (!$isTableNode(table)) return;
  const first = table.getFirstChild();
  if (!$isTableRowNode(first)) return;
  while (first.getChildrenSize() < startCol + width) addColumn(table, first.getChildrenSize());
  rows.forEach((values, y) => {
    const row = table.getChildAtIndex(startRow + y) ?? addRow(table, startRow + y);
    if (!$isTableRowNode(row)) return;
    values.forEach((value, x) => {
      const target = row.getChildAtIndex(startCol + x);
      if ($isTableCellNode(target))
        target.clear().append($createParagraphNode().append($createTextNode(value)));
    });
  });
  table.selectEnd();
}

export function TableTools() {
  const [editor] = useLexicalComposerContext();
  const [hover, setHover] = useState<{ key: string; rect: DOMRect; menu: boolean } | null>(null);
  useEffect(() => {
    const root = editor.getRootElement();
    function track(e: MouseEvent) {
      if (!(e.target instanceof Element) || e.target.closest(".ink-table-controls")) return;
      const td = e.target.closest("td,th");
      if (!td || !root?.contains(td)) {
        setHover(null);
        return;
      }
      editor.read(() => {
        const cell = $getNearestNodeFromDOMNode(td);
        if (!$isTableCellNode(cell)) return;
        if (e.type === "contextmenu") e.preventDefault();
        const key = cell.getKey();
        setHover((old) =>
          old?.menu && e.type !== "contextmenu"
            ? old
            : {
                key,
                rect: td.getBoundingClientRect(),
                menu: e.type === "contextmenu",
              },
        );
      });
    }
    function dismiss() {
      setHover(null);
    }
    document.addEventListener("mouseover", track);
    document.addEventListener("keydown", dismiss);
    root?.addEventListener("contextmenu", track);
    window.addEventListener("scroll", dismiss, true);
    const tab = editor.registerCommand(
      KEY_DOWN_COMMAND,
      (e) => {
        const s = $getSelection();
        if (e.key !== "Tab" || e.shiftKey || !$isRangeSelection(s)) return false;
        // A click followed immediately by Tab can precede Lexical's selectionchange.
        const anchor = window.getSelection()?.anchorNode;
        const node = anchor && root?.contains(anchor) ? $getNearestNodeFromDOMNode(anchor) : null;
        const cell = $getTableCellNodeFromLexicalNode(node ?? s.anchor.getNode());
        const row = cell?.getParent(),
          table = row?.getParent();
        if (!cell || !row || !$isTableNode(table) || cell.getNextSibling() || row.getNextSibling())
          return false;
        e.preventDefault();
        addRow(table, table.getChildrenSize()).selectStart();
        return true;
      },
      COMMAND_PRIORITY_CRITICAL,
    );
    const paste = editor.registerCommand(
      PASTE_COMMAND,
      (e) => {
        const s = $getSelection();
        if (!$isRangeSelection(s) || !("clipboardData" in e)) return false;
        const text = e.clipboardData?.getData("text/plain");
        if (!text || $isCodeNode(s.anchor.getNode().getTopLevelElement()) || s.hasFormat("code"))
          return false;
        if (!text.includes("\t")) return false;
        const cell = $getTableCellNodeFromLexicalNode(s.anchor.getNode());
        if (
          !cell &&
          !text.includes("\n") &&
          !e.clipboardData?.getData("text/html").includes("<table")
        )
          return false;
        e.preventDefault();
        pasteGrid(text, cell);
        return true;
      },
      COMMAND_PRIORITY_CRITICAL,
    );
    return () => {
      tab();
      paste();
      document.removeEventListener("mouseover", track);
      document.removeEventListener("keydown", dismiss);
      root?.removeEventListener("contextmenu", track);
      window.removeEventListener("scroll", dismiss, true);
    };
  }, [editor]);
  if (!hover) return null;
  const { key, rect, menu } = hover;
  function edit(action: string) {
    setHover(null);
    editor.update(() => {
      const cell = $getNodeByKey(key);
      if (!$isTableCellNode(cell)) return;
      const row = cell.getParent(),
        table = row?.getParent();
      if (!$isTableRowNode(row) || !$isTableNode(table)) return;
      const col = cell.getIndexWithinParent();
      if (action === "row") addRow(table, row.getIndexWithinParent() + 1).selectStart();
      else if (action === "column") {
        addColumn(table, col + 1);
        cell.getNextSibling()?.selectStart();
      } else if (
        action === "table" ||
        (action === "removeRow" ? table.getChildrenSize() : row.getChildrenSize()) === 1
      )
        table.replace($createParagraphNode()).selectStart();
      else if (action === "removeRow") {
        row.remove();
        const first = table.getFirstChild();
        if ($isTableRowNode(first))
          for (const c of first.getChildren())
            if ($isTableCellNode(c)) c.setHeaderStyles(TableCellHeaderStates.ROW);
        table.selectStart();
      } else {
        for (const r of table.getChildren())
          if ($isTableRowNode(r)) r.getChildAtIndex(col)?.remove();
        table.selectStart();
      }
    });
  }
  return createPortal(
    <div
      role="toolbar"
      aria-label="Table actions"
      className="ink-table-controls"
      onMouseDown={(e) => e.preventDefault()}
    >
      {menu ? (
        <div
          className="ink-menu"
          style={{
            left: Math.min(rect.left, innerWidth - 190),
            top: Math.max(6, Math.min(rect.bottom - 8, innerHeight - 200)),
          }}
        >
          {Object.entries({
            row: "Add row below",
            column: "Add column right",
            removeRow: "Delete row",
            removeColumn: "Delete column",
            table: "Delete table",
          }).map(([id, label]) => (
            <button key={id} onClick={() => edit(id)}>
              {label}
            </button>
          ))}
        </div>
      ) : (
        <>
          <button
            className="ink-edge"
            title="Add row below"
            style={{ top: rect.bottom - 9, left: rect.left + rect.width / 2 - 9 }}
            onClick={() => edit("row")}
          >
            +
          </button>
          <button
            className="ink-edge"
            title="Add column right"
            style={{ top: rect.top + rect.height / 2 - 9, left: rect.right - 9 }}
            onClick={() => edit("column")}
          >
            +
          </button>
        </>
      )}
    </div>,
    document.body,
  );
}

export function GridPicker({ choose }: { choose: (rows: number, cols: number) => void }) {
  const [size, setSize] = useState([3, 3]);
  return (
    <div className="p-1">
      <div className="mb-2 text-center text-text-muted">
        {size[0]} rows × {size[1]} columns
      </div>
      <div className="grid grid-cols-6 gap-1">
        {Array.from({ length: 36 }, (_, i) => {
          const r = Math.floor(i / 6) + 1,
            c = (i % 6) + 1;
          return (
            <button
              key={i}
              aria-label={r + " rows by " + c + " columns"}
              className={
                "size-6 rounded-sm border border-border " +
                (r <= size[0] && c <= size[1] ? "bg-accent/30" : "")
              }
              onMouseEnter={() => setSize([r, c])}
              onClick={() => choose(r, c)}
            />
          );
        })}
      </div>
    </div>
  );
}
