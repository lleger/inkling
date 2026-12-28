# Note Operations

## Auto-Save
- Open a note and type some text
- Wait ~2 seconds — the save indicator dot in the sidebar should pulse then disappear
- Refresh the page — the typed text should still be there

## Cross-Tab Remote Updates
- Open the same saved note in two tabs in the same browser profile, signed in as the same user
- Edit the note in the first tab and wait until it is saved
- Without reloading or typing in the second tab, verify that the saved text appears there
- Reload both tabs — both should show the same saved content

## Concurrent Non-Overlapping Edits
- Open a saved note with distinct first and last paragraphs in two tabs in the same browser profile
- Make the save in one tab temporarily slow (for example, throttle the network); edit the first paragraph in one tab and the last paragraph in the other before the first save reaches the other tab
- Allow both saves to finish — both tabs should eventually display both edits without a conflict warning
- Reload both tabs — both edits should still be present exactly once

## Concurrent Overlapping Edits
- Open the same saved note in two tabs in the same browser profile
- Temporarily delay the saves so you can replace the same word or paragraph with different text in both tabs before either sees the other's change
- Allow both saves to finish — one edit should save, and the other tab should keep its unsaved draft and show a warning to copy the edits before refreshing
- Copy the unsaved draft elsewhere, then reload both tabs — the saved edit should be present and should not have been silently overwritten

## Delete and Undo
- Hover a note in the sidebar, click the X delete button
- A toast should appear: "Note title" moved to Trash" with an Undo button
- Click Undo — the note should reappear in the sidebar and open in the editor

## Pin/Unpin
- Open Cmd+K, select "Pin note"
- The note should move to the top of the sidebar with a pin icon
- Open Cmd+K again — should show "Unpin note"
- Select it — note returns to its normal position

## Sidebar Context Menu
- Right-click a note in the sidebar
- A menu should appear with Open, Pin/Unpin, Move to folder, View versions, Duplicate, and Delete actions
- Select Pin or Unpin — the note should move between pinned and normal positions
- Select Move to folder — the move modal should open for that note
- Select View versions — the version history page should open for that note
- Select Duplicate — a copy of the note should be created and opened
- Right-click the note again and select Delete — the note should move to Trash with the same undo toast as the hover delete button

## Folder Context Menu
- Right-click a folder in the sidebar
- A menu should appear with Customize icon and Delete folder actions
- Select Customize icon — the folder icon picker should open for that folder
- Select Delete folder — every note in that folder and its nested folders should move to Trash, with an Undo toast to restore them

## Move to Folder
- Open Cmd+K, select "Move to folder"
- A modal should appear with a search input
- Daily and Scratch system folders should not appear as destination options, including a custom daily folder configured in Settings
- Type a folder name and select "Create <name>"
- The note should now appear under that folder in the sidebar

## Duplicate Note
- Open Cmd+K, select "Duplicate note"
- A copy of the note should be created with "(copy)" in the title

## Clear Done Tasks
- Create a note with some `- [x]` and `- [ ]` items
- Open Cmd+K — "Clear N done tasks" should appear
- Select it — checked items should be removed, unchecked remain
