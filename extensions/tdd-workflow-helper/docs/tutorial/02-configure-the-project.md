# 2. Configure the project

[← Tutorial outline](README.md) · [Next: check the workflow →](03-check-that-the-workflow-is-active.md)

Create `.pi/workflow-helper-api.ts` for editor type checking. This minimal mirror contains the fields used in this tutorial; the package also has a fuller example at [the repository's type helper](../../../../.pi/workflow-helper-api.ts).

```ts
export type CheckCommand = {
  label: string;
  command: string;
  args: string[];
  timeout: number;
  kind?: string;
};

export type PreparedTest = {
  name: string;
  path: string;
  edits: Array<{ oldText: string; newText: string }>;
};

export type ProjectTestSettings = {
  checkCommands: CheckCommand[];
  guardedPaths?: string[];
  preparedTests?: PreparedTest[];
  getPreparedTests?(args: {
    cwd: string;
    signal?: AbortSignal;
  }): PreparedTest[] | Promise<PreparedTest[]>;
  isProjectRepository(cwd: string): boolean;
  evaluateCheck(args: {
    check: CheckCommand;
    stdout: string;
    stderr: string;
    ok: boolean;
    formatCommandOutput(stdout: string, stderr: string): string;
  }): {
    output: string;
    continueChecks?: boolean;
    stopReason?: string;
  };
};
```

Create `.pi/project-test-settings.ts`:

```ts
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { CheckCommand, ProjectTestSettings } from "./workflow-helper-api";

const checkCommands: CheckCommand[] = [
  { label: "Rust tests", command: "cargo", args: ["test"], timeout: 120_000, kind: "test" },
  { label: "Rust formatting", command: "cargo", args: ["fmt", "--all", "--", "--check"], timeout: 30_000 },
  { label: "Rust lint", command: "cargo", args: ["clippy", "--all-targets", "--", "-D", "warnings"], timeout: 120_000 },
];

const settings: ProjectTestSettings = {
  checkCommands,
  isProjectRepository: (cwd) =>
    existsSync(join(cwd, "Cargo.toml")) && existsSync(join(cwd, "src", "main.rs")),
  evaluateCheck: ({ check, stdout, stderr, ok, formatCommandOutput }) => ({
    output: ok ? `${check.label} passed.` : formatCommandOutput(stdout, stderr),
    continueChecks: ok,
    stopReason: ok ? undefined : `Stopping before later checks because ${check.label} failed.`,
  }),
};

export default settings;
```

Commands run from the active project directory **in order** after successful `edit`, `write`, or `activate_test` mutations while the workflow is enabled. If tests fail, formatting and lint are not run yet. `evaluateCheck` controls the concise feedback shown to the agent; the user-visible feedback also includes the full command output. This simple version reports whether the command passed, without inventing per-test counts. For test counts or first-failure-only details, parse a stable runner output format and return a `testSummary` in `evaluateCheck` (see [chapter 11](11-parse-a-test-summary-for-jj-checkpoints.md)). `cargo clippy` requires the Clippy component; install it with `rustup component add clippy` if necessary.

The extension reads changes to the settings file on later check runs, but its repository auto-detection happens at session start. If you created the settings during an already-running session, start a new session (or use `/tdd-workflow on`) and check the status.
