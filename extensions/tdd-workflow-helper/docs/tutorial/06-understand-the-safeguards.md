# 6. Understand the safeguards

[← Tutorial outline](README.md) · [Next: activate a prepared test →](07-activate-a-user-prepared-test.md)

- `tests/` and `test/` at the project root are guarded by default. The agent's `edit`/`write` calls require confirmation in an interactive session. Changes to `.pi/project-test-settings.ts` and paths outside the project are guarded too.
- Set `guardedPaths: ["some/path/**"]` in your settings to protect additional project-relative files. Edit the settings with your approval if pi asks to change them.
- `/tdd-workflow-supervision status` shows the supervision mode. `auto` uses confirmation when a UI is available and treats runs without a UI as unsupervised. `/tdd-workflow-supervision unsupervised` is useful before leaving a session unattended: guarded test files and outside-project edits are rejected instead of prompting. Return with `/tdd-workflow-supervision supervised` or `auto`.
- `/tdd-workflow-tools status` shows disabled tools; `/tdd-workflow-tools enable bash` allows the agent to use `bash` again. That changes the tool policy, not the configured check commands. Consider the implications before enabling shell access.

These guards apply to the agent's `edit` and `write` tools, not to arbitrary shell commands or changes made outside pi. A guarded test edit can still be approved interactively; the point is to keep test changes under your control.
