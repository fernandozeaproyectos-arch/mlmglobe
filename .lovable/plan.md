# Automatic publication for verified stories

## What stops automatic publishing today
Right now, three rules for sensitive stories require a person:
1. **Company response:** a person has to record that they asked the company for comment, then wait 48 hours or record a reply.
2. **Verification sign-off:** an editor or admin has to click "Mark verification completed".
3. **Automation never publishes:** by design, the automatic system can only create drafts.

A fourth blocker, **the cover image**, has nothing to do with people. No image with confirmed rights exists, and no fallback image is set up for the site or the topic. The brief says image safeguards must not be weakened, so this will still block the FTC–Amway story after the change.

## Proposed minimal change
1. **Company response, automatic path.** A new check looks through the evidence already stored and the company's official website for a public statement. If one is found, it is saved as the response with its source. If none is found, it is saved as "no public response found" with the date and the places searched. It never invents text. This record meets the response requirement. Manual requests still work as before.
2. **Automatic verification sign-off.** The system signs off automatically when every existing check passes: exactly one verified tier A or B main source, every figure and name in the text matches the stored evidence, allegations are attributed, there are no leftover "to verify" notes, and the legal status is clear (proposed, final or alleged). If any check fails, the story goes to editorial review instead. Editing the headline, dek, body or main source still cancels the sign-off.
3. **Automatic publishing.** After a draft is created or updated, the system runs the existing publication checklist. If nothing blocks the story, it publishes. If anything blocks it, the story stays for editorial review with the reasons listed. All existing blockers stay in place, including tier E sources, rejected sources, image rights and original headlines.
4. The 3-failure pause, cost limits and audit logging stay as they are. Every automatic action is logged.

## FTC–Amway test (no text changes, no new AI calls)
- The system will search the stored evidence and Amway's official website for a statement, and record either the statement or "none found".
- It will run the automatic verification, which already covers the FTC attribution, "proposed" status, Western District of Washington and the 2-0 vote.
- **The expected remaining blocker is the cover image.** You would need to upload an image and confirm its rights, or set a site fallback image you own.

## Tests
- Rerun the 54, 210, 32 and 55 test suites. Two expectations change: a response found automatically counts as a response, and an automatic sign-off counts as sign-off. Nothing else is loosened.
- Add a small set of new tests: no public statement means no invented text, a failed automatic check sends the story to review, and an image blocker still stops publishing.

## Technical details
- One new migration: a `source` column on the response and verification tables (`manual` or `automatic`), and the blocker function accepts automatic records.
- New `autoPublish` step in the engine, run with the service role and restricted to server code. It calls the existing publish transition.
- AGENTS.md: the rule "automation must never publish" becomes "automation publishes only when there are zero blockers".
