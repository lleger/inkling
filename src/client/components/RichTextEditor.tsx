import { Suspense, lazy, useEffect, useState, useRef } from "react";
import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { OnChangePlugin } from "@lexical/react/LexicalOnChangePlugin";
import { $convertFromMarkdownString, $convertToMarkdownString } from "@lexical/markdown";
import { HeadingNode, QuoteNode } from "@lexical/rich-text";
import { ListNode, ListItemNode } from "@lexical/list";
import { CodeNode, CodeHighlightNode } from "@lexical/code";
import { LinkNode, AutoLinkNode } from "@lexical/link";
import { TableNode, TableRowNode, TableCellNode } from "@lexical/table";
import { HorizontalRuleNode } from "@lexical/react/LexicalHorizontalRuleNode";
import { HashtagNode } from "@lexical/hashtag";
import { $createParagraphNode, $getRoot, $setSelection, type EditorState } from "lexical";
import { ScrollIntoViewPlugin } from "./ScrollIntoViewPlugin";
import { UrlChipNode } from "./UrlChipNode";
import { WikiLinkNode } from "./WikiLinkNode";
import { AttachmentNode } from "./AttachmentNode";
import { richTextTheme } from "../lib/editor-theme";
import { TRANSFORMERS } from "../lib/markdown-transformers";
import { normalizeMarkdown } from "../lib/normalize-markdown";

const RichTextEnhancements = lazy(() =>
  import("./RichTextEnhancements").then((module) => ({ default: module.RichTextEnhancements })),
);

export interface RichTextEditorProps {
  initialContent: string;
  onChange: (markdown: string) => void;
  autoFocus?: boolean;
  copyMarkdownByDefault?: boolean;
  smartTypography?: boolean;
}

export function RichTextEditor({
  initialContent,
  onChange,
  autoFocus = true,
  copyMarkdownByDefault = false,
  smartTypography = true,
}: RichTextEditorProps) {
  const previousMarkdown = useRef<string | null>(null);
  const initialConfig = {
    namespace: "richtext-editor",
    theme: richTextTheme,
    onError: (error: Error) => console.error(error),
    nodes: [
      HeadingNode,
      QuoteNode,
      CodeNode,
      CodeHighlightNode,
      ListNode,
      ListItemNode,
      LinkNode,
      AutoLinkNode,
      TableNode,
      TableRowNode,
      TableCellNode,
      HorizontalRuleNode,
      HashtagNode,
      UrlChipNode,
      WikiLinkNode,
      AttachmentNode,
    ],
    editorState: () => {
      $convertFromMarkdownString(initialContent, TRANSFORMERS);
      const root = $getRoot();
      if (/\n\s*\n$/.test(initialContent) && root.getLastChild()?.getTextContent() !== "") {
        root.append($createParagraphNode());
      }
      // The Markdown importer selects the first block. Clear it for reading.
      if (autoFocus || !initialContent) root.selectEnd();
      else $setSelection(null);
    },
  };

  function handleChange(editorState: EditorState) {
    editorState.read(() => {
      // $convertToMarkdownString joins block nodes with \n\n, which corrupts
      // tables (rows must be contiguous) and accumulates blank lines inside
      // code blocks across round-trips. Normalize before emitting.
      // Tag styling can dirty Lexical nodes on mount without changing the document.
      const markdown = normalizeMarkdown($convertToMarkdownString(TRANSFORMERS));
      if (markdown === (previousMarkdown.current ?? normalizeMarkdown(initialContent))) return;
      previousMarkdown.current = markdown;
      onChange(markdown);
    });
  }

  return (
    <LexicalComposer initialConfig={initialConfig}>
      <div className="relative min-h-[300px] editor-rich">
        <RichTextPlugin
          contentEditable={<ContentEditable className="editor-input outline-none caret-accent" />}
          placeholder={
            <div className="editor-placeholder pointer-events-none absolute top-0 left-0 select-none text-text-muted">
              Start writing…
            </div>
          }
          ErrorBoundary={LexicalErrorBoundary}
        />
        <OnChangePlugin onChange={handleChange} ignoreSelectionChange />
        <ScrollIntoViewPlugin />
        <DeferredEnhancements
          autoFocus={autoFocus}
          copyMarkdownByDefault={copyMarkdownByDefault}
          smartTypography={smartTypography}
        />
      </div>
    </LexicalComposer>
  );
}

function DeferredEnhancements({
  autoFocus,
  copyMarkdownByDefault,
  smartTypography,
}: {
  autoFocus: boolean;
  copyMarkdownByDefault: boolean;
  smartTypography: boolean;
}) {
  const ready = useIdleReady();
  if (!ready) return null;
  return (
    <Suspense fallback={null}>
      <RichTextEnhancements
        autoFocus={autoFocus}
        copyMarkdownByDefault={copyMarkdownByDefault}
        smartTypography={smartTypography}
      />
    </Suspense>
  );
}

function useIdleReady() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if ("requestIdleCallback" in window) {
      const id = window.requestIdleCallback(() => setReady(true), { timeout: 1500 });
      return () => window.cancelIdleCallback(id);
    }
    const id = globalThis.setTimeout(() => setReady(true), 0);
    return () => globalThis.clearTimeout(id);
  }, []);

  return ready;
}
