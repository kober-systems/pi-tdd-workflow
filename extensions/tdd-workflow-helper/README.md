# TDD Workflow Helper

Reusable pi extension for a strict TDD workflow.

**Start here:** [Rust CLI tutorial](docs/tutorial/README.md) — a step-by-step guide to installation, project configuration, red/green feedback, safeguards, and prepared tests. For how focused checks and `jj` checkpoints manage the model's context, see [Context management](docs/context-management/README.md). This README is a compact reference.

The helper is project-language agnostic. It does not know about Flutter, Dart,
Node.js, Python, Rust, Go, or any other language by default. Instead, each
project provides `.pi/project-test-settings.ts` to adapt the workflow to its own
language, toolchain, test runner, framework, output format, and repository
detection rules.

The helper can:

- run project-defined checks in order after successful `edit`, `write`, or `activate_test` mutations, stopping at the first failing check,
- reduce its own workflow-check transcript noise before provider requests so old test runs drop out after the latest success checkpoint,
- block or confirm guarded edits outside the project or inside top-level `test/` / `tests/` folders,
- reject restricted `edit`/`write` calls when pi is running without an interactive supervisor,
- list and activate explicitly configured user-prepared tests without granting general test-edit permission,
- create a new `jj` change after successful test feedback.
- auto-enable itself for matching projects,
- temporarily disable selected tools while the workflow is active,

## Tool

`list_prepared_tests` takes no arguments and shows the names and paths of all available prepared tests, using the same static or dynamic discovery as `activate_test`. It does not modify files or run checks.

`activate_test` accepts the configured name of a prepared test. Both tools are available only while the workflow is enabled. Activation applies only the exact replacement plan authorized in project settings, and then runs the normal workflow checks.

```text
list_prepared_tests {}
activate_test { "name": "rejects expired tokens" }
```

## Commands

```text
/tdd-workflow [on|off|status]
/tdd-workflow-supervision [auto|supervised|unsupervised|status]
/tdd-workflow-tools [status|disable <tool>|enable <tool>]
/tdd-workflow-checks
/tdd-workflow-helper-test
```

## Extension layout

Install or copy the whole directory, not only `index.ts`:

```text
tdd-workflow-helper/
  index.ts
  activate-test.ts
  read-tool.ts
  checks.ts
  commands.ts
  jj.ts
  mutation-guard.ts
  output.ts
  project-settings.ts
  types.ts
  tests/
    self-tests.ts
```

## Project customization

Each project customizes the extension with a project-relative settings file. Use
this file to make the generic workflow work with any language, toolchain, or
framework:

```text
.pi/project-test-settings.ts
```

The extension always resolves this path from the active project root (`ctx.cwd`), so the extension may live inside the project or in a global/user extension directory such as `~/.pi/extensions`.

### Supervision mode

Use this before handing off an interactive session:

```text
/tdd-workflow-supervision unsupervised
```

While in `unsupervised` mode, normal implementation edits can continue, but guarded paths are rejected instead of prompting for confirmation. Switch back with `/tdd-workflow-supervision supervised` or `/tdd-workflow-supervision auto`.

### Minimal example

A fuller Flutter example is available at:

```text
examples/flutter/project-test-settings.ts
```

Copy it to your project's `.pi/project-test-settings.ts` and adjust the test
target. The same settings mechanism can be used for any other stack by changing
the commands and output parsing.

```ts
import type { ProjectTestSettings } from "./workflow-helper-api";

const projectTestSettings: ProjectTestSettings = {
  preparedTests: [
    {
      name: "rejects expired tokens",
      path: "tests/auth.test.ts",
      edits: [
        {
          oldText: 'test.skip("rejects expired tokens",',
          newText: 'test("rejects expired tokens",',
        },
      ],
    },
  ],

  checkCommands: [
    {
      label: "npm test",
      command: "npm",
      args: ["test"],
      timeout: 120_000,
      kind: "test",
    },
  ],

  isProjectRepository: (cwd) => cwd.length > 0,

  evaluateCheck: ({ stdout, stderr, ok, formatCommandOutput }) => ({
    output: formatCommandOutput(stdout, stderr),
    continueChecks: ok,
  }),
};

export default projectTestSettings;
```

### Dynamic prepared-test discovery

Projects may replace the static `preparedTests` list with language- or framework-specific discovery logic:

```ts
const projectTestSettings: ProjectTestSettings = {
  getPreparedTests: async ({ cwd, signal }) => {
    return discoverPreparedTests(cwd, signal);
  },

  // Remaining settings...
};
```

The callback may return `PreparedTest[]` directly or through a promise. It receives the active project directory and the tool call's abort signal. When `getPreparedTests` is defined, its complete result takes precedence over `preparedTests`; an empty result does not fall back to the static list. Without the callback, the existing static behavior is unchanged.

### Type helper file

For local type safety, create:

```text
.pi/workflow-helper-api.ts
```

and export the project settings contract from there. This repository already contains such a file. New projects can copy it and then import:

```ts
import type { ProjectTestSettings } from "./workflow-helper-api";
```

The extension intentionally does not statically import this project-local file, because the extension can be installed outside the project.

### Required settings shape

`ProjectTestSettings` provides:

- `checkCommands`: ordered commands to run. Later commands are hidden until earlier commands pass.
- `guardedPaths?`: additional project-relative glob patterns that require confirmation in supervised mode and are rejected in unsupervised mode.
- `preparedTests?`: static named, project-relative activation plans. Each plan targets one file and contains exact, non-overlapping replacements. The complete plan is validated before the file is written.
- `getPreparedTests?({ cwd, signal })`: optional synchronous or asynchronous discovery callback returning the complete `PreparedTest[]` list. It takes precedence over `preparedTests` when present.
- `isProjectRepository(cwd)`: auto-enable predicate for the current project.
- `evaluateCheck(...)`: converts command results into user-facing output and can explicitly stop later checks with `continueChecks: false`.
- `runSelfTests?()`: optional project-specific self-tests run by `/tdd-workflow-helper-test`.

## Notes for future extraction

The project-local `.pi/workflow-helper-api.ts` should eventually move to a shared package, for example `@your-org/pi-workflow-helper-api`. Then every project settings file and this extension can import the same type contract from that package instead of keeping structural mirrors.
