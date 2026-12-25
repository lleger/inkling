import { Suspense, lazy, useEffect, useState } from "react";
import { HistoryPlugin } from "@lexical/react/LexicalHistoryPlugin";
import { ListPlugin } from "@lexical/react/LexicalListPlugin";
import { CheckListPlugin } from "@lexical/react/LexicalCheckListPlugin";
import { MarkdownShortcutPlugin } from "@lexical/react/LexicalMarkdownShortcutPlugin";
import { HorizontalRulePlugin } from "@lexical/react/LexicalHorizontalRulePlugin";
import { TablePlugin } from "@lexical/react/LexicalTablePlugin";
import { UrlChipPlugin } from "./UrlChipNode";
import { WikiLinkPlugin } from "./WikiLinkNode";
import { AutoFocusPlugin } from "./editor/plugins/AutoFocusPlugin";
import { ChecklistHitZonePlugin } from "./editor/plugins/ChecklistHitZonePlugin";
import { ChecklistShortcutPlugin } from "./editor/plugins/ChecklistShortcutPlugin";
import { ClickableLinkPlugin } from "./editor/plugins/ClickableLinkPlugin";
import { ListIndentPlugin } from "./editor/plugins/ListIndentPlugin";
import { MarkdownPastePlugin } from "./editor/plugins/MarkdownPastePlugin";
import { SmartTypographyPlugin } from "./editor/plugins/SmartTypographyPlugin";
import { TagZonePlugin } from "./editor/plugins/TagZonePlugin";
import { TRANSFORMERS } from "../lib/markdown-transformers";

const FloatingToolbar = lazy(() =>
  import("./FloatingToolbar").then((module) => ({ default: module.FloatingToolbar })),
);
const CopyAsMarkdownPlugin = lazy(() =>
  import("./editor/plugins/CopyAsMarkdownPlugin").then((module) => ({
    default: module.CopyAsMarkdownPlugin,
  })),
);

interface RichTextEnhancementsProps {
  autoFocus: boolean;
  copyMarkdownByDefault: boolean;
  smartTypography: boolean;
}

export function RichTextEnhancements({
  autoFocus,
  copyMarkdownByDefault,
  smartTypography,
}: RichTextEnhancementsProps) {
  return (
    <>
      <span hidden data-rich-text-enhancements-ready="true" />
      <HistoryPlugin />
      <ListPlugin />
      <CheckListPlugin />
      <ListIndentPlugin />
      <MarkdownShortcutPlugin transformers={TRANSFORMERS} />
      <MarkdownPastePlugin />
      <TablePlugin />
      <HorizontalRulePlugin />
      <SmartTypographyPlugin enabled={smartTypography} />
      <TagZonePlugin />
      <ChecklistHitZonePlugin />
      <ChecklistShortcutPlugin />
      <DeferredFloatingToolbar />
      <ClickableLinkPlugin />
      <DeferredCopyAsMarkdownPlugin copyMarkdownByDefault={copyMarkdownByDefault} />
      <UrlChipPlugin />
      <WikiLinkPlugin />
      {autoFocus && <AutoFocusPlugin />}
    </>
  );
}

function DeferredFloatingToolbar() {
  const ready = useIdleReady();
  if (!ready) return null;
  return (
    <Suspense fallback={null}>
      <FloatingToolbar />
    </Suspense>
  );
}

function DeferredCopyAsMarkdownPlugin({
  copyMarkdownByDefault,
}: {
  copyMarkdownByDefault: boolean;
}) {
  const ready = useIdleReady();
  if (!ready) return null;
  return (
    <Suspense fallback={null}>
      <CopyAsMarkdownPlugin copyMarkdownByDefault={copyMarkdownByDefault} />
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
