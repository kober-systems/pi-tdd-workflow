# 11. Parse a test summary for `jj` checkpoints (optional)

[← Tutorial outline](README.md)

The minimal settings in [chapter 2](02-configure-the-project.md) deliberately report only command success. To let the helper create a `jj` checkpoint after green checks, it needs actual test counts. This example parses the `test result:` lines printed by default human-readable `cargo test` output. Cargo runs multiple test binaries (including doctests), so **sum all result lines**, not just the first. Keep the chapter 2 `cargo test` command unchanged; do not use a custom reporter without adjusting the parser. For production integrations, prefer a stable machine-readable test reporter when one is available.

First, add this type to `.pi/workflow-helper-api.ts` and add the optional field to the return type of its existing `evaluateCheck` declaration:

```ts
export type WorkflowTestSummary = {
  passed: number;
  failed: number;
  skipped: number;
  total: number;
  msg?: string;
};

// Inside evaluateCheck's return type, next to output:
testSummary?: WorkflowTestSummary;
```

In `.pi/project-test-settings.ts`, add this function before `const settings` (and merge `WorkflowTestSummary` into the existing type import):

```ts
function parseCargoTestSummary(stdout: string): WorkflowTestSummary | undefined {
  const lines = stdout.split(/\r?\n/).filter((line) => line.startsWith("test result: "));
  if (lines.length === 0) return undefined;

  let passed = 0;
  let failed = 0;
  let skipped = 0;
  for (const line of lines) {
    const match = /^test result: ok\. (\d+) passed; (\d+) failed; (\d+) ignored; \d+ measured; \d+ filtered out;/.exec(line);
    if (!match) return undefined; // Do not trust incomplete or unfamiliar output.
    passed += Number(match[1]);
    failed += Number(match[2]);
    skipped += Number(match[3]);
  }
  return { passed, failed, skipped, total: passed + failed + skipped };
}
```

Replace the `evaluateCheck` property from chapter 2 with:

```ts
evaluateCheck: ({ check, stdout, stderr, ok, formatCommandOutput }) => {
  const testSummary = check.kind === "test" && ok
    ? parseCargoTestSummary(stdout)
    : undefined;
  const missingSummary = check.kind === "test" && ok && !testSummary;
  return {
    output: missingSummary
      ? `Could not parse Cargo test results.\n${formatCommandOutput(stdout, stderr)}`
      : ok ? `${check.label} passed.` : formatCommandOutput(stdout, stderr),
    testSummary,
    continueChecks: ok && !missingSummary,
    stopReason: missingSummary
      ? "Stopping: Cargo test output has no recognizable complete summary."
      : ok ? undefined : `Stopping before later checks because ${check.label} failed.`,
  };
},
```

On a failing command, the original diagnostics remain visible and later checks stop; this example does not infer counts from a partial run. On a successful command with unrecognized output, it stops rather than inventing a passing summary. Here `skipped` counts Cargo's **ignored** tests; `filtered out` is not a run or skipped test. The helper requires `passed > 0`, `failed === 0`, and `passed + skipped === total` before it attempts `jj` automation. Zero passing tests cannot create a checkpoint.

To see cleanup, run this in a **`jj` repository with working-copy changes**: activate a prepared test, make it pass, and let *all* ordered checks succeed. If `jj status`, `jj describe` (when needed), and `jj new` succeed, the helper emits a checkpoint. Before the next model request it reduces older workflow-check messages as described in [Context management](../context-management/README.md). A Git-only project, a clean `jj` working copy, a failed later check, or an unsuccessful `jj new` does not create that checkpoint. The tutorial still works without this optional step.
