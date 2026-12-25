# Rich Text Features

## Floating Toolbar
- Select text in rich text mode
- A floating toolbar should appear above the selection
- The compact toolbar includes the block type, bold, italic, strikethrough, inline code, link and more actions
- Change the block type to a heading, quote, bullet list, numbered list, checklist or code block, then back to text
- Click Bold — selected text should become bold
- Click again — bold should be removed

## Checklists
- Type `- [ ] ` at the start of a line
- It should convert to a checkbox
- Click the checkbox — it toggles checked/unchecked
- Checked items show strikethrough styling

## Tab Indentation
- In a bullet list, place cursor on an item and press Tab
- The item should nest under the previous item (indent)
- Press Shift+Tab — it should outdent back

## Smart Typography
- Type `--` — should convert to an em-dash (—)
- Type `"hello"` — quotes should become curly ("hello")
- Type `...` — should convert to an ellipsis (…)

## Clickable Links
- Create a link in the editor
- Cmd+click the link — it should open in a new tab

## URL Chips
- Paste or type a standalone `https://` URL in rich text mode
- It should convert to an inline URL chip showing fetched page metadata when available
- Backspace next to the chip should remove the whole chip
- Copying or switching modes should preserve the URL in markdown form

## Wiki Links And Backlinks
- Type `[[` in rich text mode
- A picker should appear with matching notes
- Selecting a note inserts an inline wiki-link chip that navigates to that note when clicked
- Opening the linked note's details panel should show the source note under Backlinks

## Tables
- In markdown mode, type a markdown table
- Switch to rich text mode — table should render with headers and borders

## Copy Rich Text
- In rich text mode, select a heading and copy (Cmd+C)
- Paste into a rich destination such as Slack or a rich text field — formatting should be preserved as rich text, not pasted as markdown source
- Paste into a plain-text app — the readable text should paste without markdown markers when possible

## Copy as Markdown
- In rich text mode, select a heading and copy with Cmd+Ctrl+Shift+C
- Paste into a plain-text app — should be the markdown source (e.g. `# Heading`)
- Copying a paragraph with a link via Cmd+Ctrl+Shift+C preserves `[text](url)` syntax
- Copying a list item via Cmd+Ctrl+Shift+C preserves `- ` prefix

## Paste Markdown
- In rich text mode, paste markdown such as `# Heading` followed by `- item`
- The pasted content should render as rich text: heading text should become a heading and list markers should become list items
- Plain prose without markdown syntax should still paste as normal text


## Slash commands
- Start a rich text paragraph with `/`. Arrow keys change the selection and Enter runs it.
- Type `/check` and press Enter to start a checklist. Type `/date` to insert today's local date.
- Choose Link to note to open the existing wiki picker, or Attachment to open the file picker.
- Escape dismisses the command menu and leaves the typed text intact. A slash inside prose should not open the menu.

## Selection and link actions
- Select a phrase and paste a URL. The phrase should become the clickable label.
- Click the link and edit its destination. Copy the link and unlink it without losing the label.
- Select a phrase and use Link to search for an existing note. Choose it to insert a wiki link.
- From More actions, copy selected Markdown or clear inline formatting.
- Extract a formatted phrase to a new note. Confirm the new note contains the formatted text and the source contains a link to it. Reload to verify both.

## Table editing
- Choose Table from the slash menu and pick a two-by-two grid.
- Tab through the cells. Tab in the last cell adds a row and moves to its first cell.
- Hover a cell and add a row or column using the edge buttons. Right-click to delete a row or column.
- Paste two rows of tab-separated spreadsheet data into a cell and check that the table expands.
- Add bold text and a literal pipe to a cell. Switch to Markdown and back and verify the same cell content and column count.

## Block actions
- On desktop, hover a paragraph and drag the handle to reorder it. Verify the new order after reload.
- Click the handle to duplicate a block, change its type, copy Markdown or delete it. Focus mode hides handles.
- Move a block to an existing note. Its Markdown should be appended after the destination's existing content.
- Simulate a failed destination save. The source block should remain in place.

## Reversible shortcuts
- With smart typography enabled, type `->`, `<-`, `=>` and `...`. Backspace immediately after each substitution should restore the literal characters.
- At the start of a paragraph type `---`, `[] `, `[x] ` or three backticks followed by a language and a space. Backspace immediately restores the shortcut.
- Check that arrows, dashes and quotes stay literal in code blocks, inline code and URLs.
