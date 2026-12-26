# Inkling design principles

Inkling should feel quick to navigate and quiet to write in. Keep the distinctive green ink drop and Fraunces wordmark. Borrow Linear’s keyboard fluency and Cladd’s consistent sizing and surface hierarchy. Keep Base UI for interactive primitives and Lexical for production editing.

## Fast enough to stay in the thought

- Show input, selection and navigation immediately. Save in the background and give pending, failed and offline states distinct labels. Never imply a remote save from a local write.
- Aim for visible feedback within 100 ms and p75 INP below 200 ms. Profile on a midrange phone with a large library before rollout. These are targets.
- Keep work per keystroke small. Isolate editor updates, index search and window long lists as needed. Open the last note without waiting on unrelated panels.

## Make the words the focus

- Use navigation, list and paper surfaces with fine dividers. Reserve shadows for floating controls. Give selection a persistent tint distinct from hover, with a second cue such as weight or an indicator.
- Use compact 13–14 px controls and a comfortable 17 px writing size at about 1.65 line height. Cap the reading column near 680 px. Let titles wrap. Illustrations belong to individual notes.
- Support keyboard and pointer access to the same actions. Preserve scroll, selection and focus when moving between panes. Keep recurring actions in predictable positions.

## Design for the phone first

- Give each destination the whole screen when three columns crowd the writing area. Back should return to the same list position and filter. Keep search and capture within reach.
- Aim for 44 px touch targets. Test at 320 px and with larger text, the software keyboard, safe areas, landscape, touch selection and screen readers. Avoid hover-only actions.
- Verify both themes independently. Target WCAG AA contrast, visible keyboard focus and labels for icons. Never encode meaning solely in color.

## Motion should explain the change

- Use 120–180 ms ease-out feedback. Slide a short distance for a change of place and fade new content gently. Keep typing and repeated keyboard navigation responsive. Avoid moving surrounding text on hover.
- Prefer transforms and opacity. Respect reduced motion and allow interruptions. Check rapid note switching for flicker and lost focus.

## Evaluate the workspace

Try resizing the list, switching themes, searching with Cmd/Ctrl+K and writing in focus mode. On a phone, filter the list, edit a note and return to the same results. Check that formatting survives a reload and that the editor stays responsive during rapid switches.

The dedicated Cloudflare preview build copies `wrangler.workspace-preview.jsonc` over `wrangler.jsonc` in its disposable checkout before building. It uses a separate database, bucket and sign-in secret. Email delivery is excluded. Use the provisioned test login and disposable content.
