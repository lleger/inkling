import {
  $convertFromMarkdownString,
  BOLD_ITALIC_STAR,
  BOLD_ITALIC_UNDERSCORE,
  BOLD_STAR,
  BOLD_UNDERSCORE,
  CHECK_LIST,
  INLINE_CODE,
  ITALIC_STAR,
  ITALIC_UNDERSCORE,
  STRIKETHROUGH,
  HEADING,
  QUOTE,
  ORDERED_LIST,
  UNORDERED_LIST,
  CODE,
  LINK,
  type TextMatchTransformer,
  type Transformer,
  type MultilineElementTransformer,
} from "@lexical/markdown";
import { HorizontalRuleNode } from "@lexical/react/LexicalHorizontalRuleNode";
import type { ElementTransformer } from "@lexical/markdown";
import {
  $createHorizontalRuleNode,
  $isHorizontalRuleNode,
} from "@lexical/react/LexicalHorizontalRuleNode";
import {
  $createTableNode,
  $createTableRowNode,
  $createTableCellNode,
  $isTableNode,
  $isTableRowNode,
  $isTableCellNode,
  TableNode,
  TableRowNode,
  TableCellNode,
  TableCellHeaderStates,
} from "@lexical/table";
import { $createParagraphNode } from "lexical";
import { $createUrlChipNode, $isUrlChipNode, UrlChipNode } from "../components/UrlChipNode";
import { $createWikiLinkNode, $isWikiLinkNode, WikiLinkNode } from "../components/WikiLinkNode";
import {
  $createAttachmentNode,
  $isAttachmentNode,
  AttachmentNode,
  attachmentMarkdown,
} from "../components/AttachmentNode";

const HR: ElementTransformer = {
  dependencies: [HorizontalRuleNode],
  export: (node) => {
    return $isHorizontalRuleNode(node) ? "---" : null;
  },
  regExp: /^(---|\*\*\*|___)\s?$/,
  replace: (parentNode, _children, _match, isImport) => {
    const node = $createHorizontalRuleNode();
    parentNode.replace(node);
    if (isImport) {
      node.selectNext();
    }
  },
  type: "element",
};

const TABLE_ROW_RE = /^\|(.+)\|\s*$/;
const TABLE_SEPARATOR_RE = /^\|[\s:]*-{2,}[\s:]*(\|[\s:]*-{2,}[\s:]*)*\|\s*$/;

function parseCells(row: string): string[] {
  return row
    .split(/(?<!\\)\|/)
    .slice(1, -1)
    .map((cell) => cell.trim().replace(/\\\|/g, "|"));
}

// Cell content is inline Markdown. Parsing block syntax here would turn a
// literal "#1" or a nested pipe row into another block inside the table.
function fillCell(cell: TableCellNode, value: string) {
  if (!value) {
    cell.append($createParagraphNode());
    return;
  }
  $convertFromMarkdownString(
    value,
    TRANSFORMERS.filter((t) => t.type === "text-format" || t.type === "text-match"),
    cell,
  );
}

const TABLE: MultilineElementTransformer = {
  dependencies: [TableNode, TableRowNode, TableCellNode],
  export: (node, traverse) => {
    if (!$isTableNode(node)) return null;

    const rows = node.getChildren();
    if (rows.length === 0) return null;

    const lines: string[] = [];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (!$isTableRowNode(row)) continue;

      const cells = row.getChildren();
      const cellTexts = cells.map((cell) => {
        if (!$isTableCellNode(cell)) return "";
        return traverse(cell).replace(/\|/g, "\\|").replace(/\n/g, " ").trim();
      });

      lines.push(`| ${cellTexts.join(" | ")} |`);

      if (i === 0) {
        lines.push(`| ${cellTexts.map(() => "---").join(" | ")} |`);
      }
    }

    return lines.join("\n");
  },
  regExpStart: TABLE_ROW_RE,
  handleImportAfterStartMatch: ({ lines, rootNode, startLineIndex }) => {
    // We need: header, separator (next line), then data rows
    const headerLine = lines[startLineIndex];
    const separatorLine = lines[startLineIndex + 1];

    if (!separatorLine || !TABLE_SEPARATOR_RE.test(separatorLine)) {
      return null; // Not a table, let other transformers handle it
    }

    const headerCells = parseCells(headerLine);

    // Collect data rows
    const dataRows: string[][] = [];
    let endLine = startLineIndex + 2;
    while (endLine < lines.length && TABLE_ROW_RE.test(lines[endLine])) {
      dataRows.push(parseCells(lines[endLine]));
      endLine++;
    }

    // Build the table
    const table = $createTableNode();

    const headerRow = $createTableRowNode();
    for (const cellText of headerCells) {
      const cell = $createTableCellNode(TableCellHeaderStates.ROW);
      fillCell(cell, cellText);
      headerRow.append(cell);
    }
    table.append(headerRow);

    for (const cells of dataRows) {
      const row = $createTableRowNode();
      for (let i = 0; i < headerCells.length; i++) {
        const cell = $createTableCellNode(TableCellHeaderStates.NO_STATUS);
        fillCell(cell, cells[i] || "");
        row.append(cell);
      }
      table.append(row);
    }

    rootNode.append(table);

    return [true, endLine - 1];
  },
  replace: () => {
    // Not used — handleImportAfterStartMatch handles import.
    // This is only called for markdown shortcut transforms (typing in editor),
    // which we don't support for tables.
    return false;
  },
  type: "multiline-element",
};

// URL chip — round-trips as a self-labeled markdown link `[url](url)` so
// it's valid everywhere and renders as a clickable link in any markdown
// viewer. The "text === href" rule distinguishes a chip from a regular
// labeled link `[click here](url)` which stays as a LinkNode.
//
// Also accepts `<url>` autolink form on import for backwards compatibility
// with notes saved by earlier versions.
const URL_CHIP_SELF_LABELED: TextMatchTransformer = {
  dependencies: [UrlChipNode],
  export: (node) => {
    if (!$isUrlChipNode(node)) return null;
    const u = node.getUrl();
    return `[${u}](${u})`;
  },
  // Match `[<url>](<same-url>)` exactly. The `\1` backreference enforces
  // text === href; anything else falls through to the regular LINK
  // transformer below.
  importRegExp: /\[(https?:\/\/[^\]\s]+)\]\(\1\)/,
  regExp: /\[(https?:\/\/[^\]\s]+)\]\(\1\)$/,
  replace: (textNode, match) => {
    const [, url] = match;
    textNode.replace($createUrlChipNode(url));
  },
  trigger: ")",
  type: "text-match",
};

// Backwards-compat: import-only fallback for `<url>` autolinks written
// by earlier versions. No export — exports go through the canonical form
// above.
const URL_CHIP_AUTOLINK_LEGACY: TextMatchTransformer = {
  dependencies: [UrlChipNode],
  export: () => null,
  importRegExp: /<(https?:\/\/[^\s<>"]+)>/,
  regExp: /<(https?:\/\/[^\s<>"]+)>$/,
  replace: (textNode, match) => {
    const [, url] = match;
    textNode.replace($createUrlChipNode(url));
  },
  trigger: ">",
  type: "text-match",
};

// Wiki-link: `[[<id>|<title-snapshot>]]`. The id is canonical (stable
// across renames); the title is sugar that renderers can fall back to
// when offline. Not portable to other markdown tools but you've decided
// that's fine until sharing lands.
const WIKI_LINK: TextMatchTransformer = {
  dependencies: [WikiLinkNode],
  export: (node) => {
    if (!$isWikiLinkNode(node)) return null;
    // Lexical parses inline emphasis before text-match transformers.
    // Protect delimiters in literal titles without changing the target ID.
    const label = node
      .getTitleSnapshot()
      .replace(/[&*_`~[\]\\\r\n]/g, (char) => `&#${char.charCodeAt(0)};`);
    return `[[${node.getNoteId()}|${label}]]`;
  },
  importRegExp: /\[\[([a-f0-9]+)\|([^\]\n]*)\]\]/,
  regExp: /\[\[([a-f0-9]+)\|([^\]\n]*)\]\]$/,
  replace: (textNode, match) => {
    const [, id, title] = match;
    const label = title.replace(/&#(10|13|38|42|91|92|93|95|96|126);/g, (_, code) =>
      String.fromCharCode(Number(code)),
    );
    textNode.replace($createWikiLinkNode(id, label));
  },
  trigger: "]",
  type: "text-match",
};

const ATTACHMENT: TextMatchTransformer = {
  dependencies: [AttachmentNode],
  export: (node) => {
    if (!$isAttachmentNode(node)) return null;
    return attachmentMarkdown(node.getPayload());
  },
  importRegExp: /(!?)\[([^\]\n]*)\]\(\/api\/attachments\/([a-f0-9-]+)\/content\)/,
  regExp: /(!?)\[([^\]\n]*)\]\(\/api\/attachments\/([a-f0-9-]+)\/content\)$/,
  replace: (textNode, match) => {
    const [, bang, filename, id] = match;
    textNode.replace(
      $createAttachmentNode({
        id,
        filename: filename || "attachment",
        contentType: bang ? "image/*" : "application/octet-stream",
      }),
    );
  },
  trigger: ")",
  type: "text-match",
};

export const TRANSFORMERS: Transformer[] = [
  TABLE,
  HEADING,
  QUOTE,
  CODE,
  CHECK_LIST,
  UNORDERED_LIST,
  ORDERED_LIST,
  HR,
  BOLD_ITALIC_STAR,
  BOLD_ITALIC_UNDERSCORE,
  BOLD_STAR,
  BOLD_UNDERSCORE,
  INLINE_CODE,
  ITALIC_STAR,
  ITALIC_UNDERSCORE,
  STRIKETHROUGH,
  ATTACHMENT,
  WIKI_LINK,
  URL_CHIP_SELF_LABELED,
  URL_CHIP_AUTOLINK_LEGACY,
  LINK,
];
