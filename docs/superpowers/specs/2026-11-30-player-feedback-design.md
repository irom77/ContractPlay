# Player feedback inbox

## Intent

Give solo and online players a quick way to report a bug or request an enhancement, with enough context for an administrator to reproduce the situation. Reports go into the existing private `/admin` area for review.

## Goals

- Make it possible to submit a short report from the table without losing the current hand.
- Automatically capture the app view and attach useful game diagnostics.
- Keep reports and their attachments private to signed-in admins.
- Retain an admin workflow to inspect and remove reports.

## Non-goals

- Automatically create GitHub issues or send email.
- Add a public report list or expose reports to other players.
- Capture the browser chrome or anything outside the app.

## Approaches

- **GitHub issue automation:** create labeled issues through a Worker token. The GitHub issue API does not accept image attachments directly, so this also needs image hosting and repository write credentials.
- **Private admin inbox (chosen):** store reports and screenshots in D1, then review them on the existing admin page. This reuses the present Worker, D1, and signed-in admin controls and needs no new credentials.

The private inbox is chosen because it keeps the screenshot beside its diagnostics while limiting repository access. An admin can copy a report into GitHub manually when useful.

## User flow

- A **Feedback** action is available from solo and online table menus, including while reviewing a hand.
- Opening it captures the app shell as an image and opens a dialog with type (**Bug** or **Enhancement**), a short title, and a description. The player can preview or remove the image before submitting.
- The dialog explains that the screenshot and game context will be sent to ContractPlay administrators. Submission is an explicit action; the form does not send on open.
- The client reports the app version, page URL, browser user-agent, timestamp, screenshot, and current game context. The context includes table ID when online, hand/board number, vulnerability, phase, current actor/turn, auction, all played cards so far, and a PBN/deal representation when available. Solo and revealed online deals can include full PBN. For active online hands the service only gives the client visible cards; diagnostics must preserve hidden hands as unknown and must not try to reconstruct them.
- The form reports success or a clear failure and keeps the entered text available after a failed submission.
- On `/admin`, a **Feedback** section lists newest reports and lets an admin inspect the text, screenshot, diagnostics, and submitted date, then delete a report.

## Constraints and privacy

- `packages/core` remains platform-neutral. Screenshot capture and report composition belong in the client; persistence and access control belong in the Worker.
- Public report submission is rate-limited by client address using the existing D1-backed admission pattern. Bound title, description, metadata, and image sizes before storing.
- Report listing, detail, and deletion use the existing `requireAdmin` guard and no-store responses. Report text and screenshot never appear in public APIs or logs.
- The form tells players that submitting shares the screenshot and deal context with ContractPlay administrators. A full PBN includes all four hands, including opponents' hidden cards; this is captured only when the client already has a revealed full deal (such as solo or a completed online hand).
- Store screenshots as bounded image data in D1 in a new migration. Admin list responses omit image bytes; fetch image data only when a report is opened. Reports remain until an admin deletes them.
- The browser app captures its own app shell, not browser chrome. Screenshot capture may fail in an unsupported rendering environment; in that case the player can still submit without the image.

## Implementation calls left to the builder

- Choose an existing compatible DOM-to-image library or a small established equivalent for app-shell capture; do not add a broad browser automation/runtime dependency.
- Keep diagnostic serialization focused on reproducible game data and avoid account email, player IDs, auth/session secrets, or hidden online cards.
- Follow existing admin tab and server route conventions. Add focused client and Worker tests using workspace-defined scripts.

## Approval

The user chose a private `/admin` inbox, approved including the auction, vulnerability, phase/actor, and visible played cards in report diagnostics, and approved implementation on 2026-11-30.
