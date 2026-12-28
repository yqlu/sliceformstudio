# Browser tests

- Take `test` and the helpers from `support`, also if you only want a screenshot. They turn motion off, fail on errors in the console, and get around what Playwright does wrong in an installed Firefox.
- Never read the screen right after an action. The canvas follows a frame later, colors fade in, and a dialog can be seen before it has the keyboard. Wait with `expect.poll` for what should be there, and not for a time.
- What is pressed comes to the front, so its group has another number after that. Find it by its shape (`tileWith`).
- If something is marked under the mouse, also test the way from one target to the next, and not only the targets.
- Fingers, high contrast and dropped files only work in Chromium. Skip those tests in Firefox, as the others do.
- See a new test fail without your change. Then run it with `--repeat-each=20` in both browsers.
- Two runs at the same time need folders of their own (`--output`). Otherwise they delete each other's files, and the errors look like faults of the app.
- If the page is suddenly closed in Firefox, that is most likely Playwright, see `TOOL_CRASH`.
- In a full run in Firefox, a test in `motion.spec.ts`, or the one that zooms the preview of a cutting template, can fail because the computer is busy. Run it alone a few times before you look for a cause.
