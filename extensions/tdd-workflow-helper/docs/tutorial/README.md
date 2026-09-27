# Tutorial: build a Rust CLI with the TDD workflow helper

This tutorial shows how to use and configure the `tdd-workflow-helper`
extension in a **separate Rust project**. You will build a
dependency-free `greeter` CLI in two test-driven steps: first a library
function, then a command-line interface.

By the end, the project will look like this:

```text
greeter/
  Cargo.toml
  src/
    lib.rs
    main.rs
  tests/
    greeting.rs
    cli.rs
  .pi/
    workflow-helper-api.ts
    project-test-settings.ts
```

You need Rust/Cargo, pi, and a local checkout of this package. The
commands below assume an interactive pi session so you can approve
guarded changes. The tutorial uses only the Rust standard library; the
`.ts` files configure pi, not the Rust program.

## 1. Create the project and load the extension

In a terminal, outside this package's checkout:

```sh
cargo new greeter
cd greeter
pi install -l /absolute/path/to/pi-tdd-workflow
```

Replace the absolute path with the path to your checkout of this
repository. `-l` records the local package in this project's
`.pi/settings.json`; omit it to install in your user settings instead.
pi may ask you to trust project-local resources. Review what you
install: extensions and project settings execute code with your
permissions.

Start pi from the **`greeter` directory** after creating the settings in
the next step. The extension looks for `.pi/project-test-settings.ts`
relative to the active project directory, not relative to its
installation directory.

## 2. Configure the project

Create `.pi/workflow-helper-api.ts` for editor type checking.
This minimal mirror contains the fields used in this tutorial;
the package also has a fuller example at [the repository's type
helper](../../../../.pi/workflow-helper-api.ts).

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
  {
    label: "Rust tests",
    command: "cargo",
    args: ["test"],
    timeout: 120_000,
    kind: "test",
  },
  {
    label: "Rust formatting",
    command: "cargo",
    args: ["fmt", "--all", "--", "--check"],
    timeout: 30_000,
  },
  {
    label: "Rust lint",
    command: "cargo",
    args: ["clippy", "--all-targets", "--", "-D", "warnings"],
    timeout: 120_000,
  },
];

const settings: ProjectTestSettings = {
  checkCommands,
  isProjectRepository: (cwd) =>
    existsSync(join(cwd, "Cargo.toml")) &&
    existsSync(join(cwd, "src", "main.rs")),
  evaluateCheck: ({ check, stdout, stderr, ok, formatCommandOutput }) => ({
    output: ok ? `${check.label} passed.` : formatCommandOutput(stdout, stderr),
    continueChecks: ok,
    stopReason: ok
      ? undefined
      : `Stopping before later checks because ${check.label} failed.`,
  }),
};

export default settings;
```

Commands run from the active project directory **in order** after
successful `edit`, `write`, or `activate_test` mutations while
the workflow is enabled. If tests fail, formatting and lint are
not run yet. `evaluateCheck` controls the concise feedback shown
to the agent; the user-visible feedback also includes the full
command output. This simple version reports whether the command
passed, without inventing per-test counts. For test counts or
first-failure-only details, parse a stable runner output format and
return a `testSummary` in `evaluateCheck` (see [§11: Parse a test summary for `jj` checkpoints](#11-parse-a-test-summary-for-jj-checkpoints)). `cargo
clippy` requires the Clippy component; install it with `rustup component
add clippy` if necessary.

The extension reads changes to the settings file on later check runs,
but its repository auto-detection happens at session start. If you
created the settings during an already-running session, start a new
session (or use `/tdd-workflow on`) and check the status.

## 3. Check that the workflow is active

Start pi in `greeter`, then enter:

```text
/tdd-workflow status
```

Expect `TDD workflow checks are enabled.` because the settings file
exists and the repository predicate matches. The `bash` tool is disabled
by default while the workflow is on; the extension itself still runs
the configured Cargo commands. You can explicitly rerun the configured
checks with:

```text
/tdd-workflow-checks
```

This is useful before the first edit or after changing something outside
pi. Successful agent `edit`/`write` calls run the checks automatically;
don't run the same checks separately just to get red/green feedback.
You can turn automatic checks off with `/tdd-workflow off` and back on
with `/tdd-workflow on`. Turning them on manually does **not** create a
missing settings file.

## 4. Red → green: test the library

Ask pi to add `tests/greeting.rs` with a test for the public library
function:

```rust
use greeter::greet;

#[test]
fn greets_a_name() {
    assert_eq!(greet("Ada"), "Hello, Ada!");
}
```

Or create the file yourself before continuing. Because `tests/` is
guarded, an interactive pi session asks for confirmation before the
agent writes the test. Approve it only if the proposed test matches what
you want. The test is intentionally red: `src/lib.rs` and `greet` do not
exist yet, so the automatic `cargo test` check fails to compile; later
checks stay hidden.

Now ask pi to implement only that behavior in `src/lib.rs`:

```rust
pub fn greet(name: &str) -> String {
    format!("Hello, {name}!")
}
```

After the successful file write, the extension reruns `cargo test`. Once
the library test passes, it proceeds to formatting and Clippy. If either
fails, fix it and let the next edit trigger another check run. The
initial `src/main.rs` still builds as the Cargo-generated hello-world
binary.

## 5. Red → green: test the CLI

Add `tests/cli.rs` (approve the guarded edit if pi proposes it):

```rust
use std::process::Command;

#[test]
fn greets_the_name_from_the_command_line() {
    let output = Command::new(env!("CARGO_BIN_EXE_greeter"))
        .arg("Ada")
        .output()
        .expect("greeter should start");

    assert!(output.status.success());
    assert_eq!(String::from_utf8(output.stdout).unwrap(), "Hello, Ada!\n");
}
```

`CARGO_BIN_EXE_greeter` is provided by Cargo for integration tests; no
CLI testing crate is needed. This test is red because Cargo's generated
`main.rs` still prints `Hello, world!`.

Ask pi to update `src/main.rs` to use the library:

```rust
use std::env;

fn main() {
    let name = env::args()
        .nth(1)
        .expect("provide a name, for example: greeter Ada");
    println!("{}", greeter::greet(&name));
}
```

The next automatic run should pass the library and CLI tests, then
formatting and lint. The CLI now prints `Hello, Ada!` for `greeter Ada`.
The no-argument case is deliberately not specified by these tests; add
another test before changing its behavior.

## 6. Understand the safeguards

- `tests/` and `test/` at the project root are guarded by default. The
  agent's `edit`/`write` calls require confirmation in an interactive
  session. Changes to `.pi/project-test-settings.ts` and paths outside
  the project are guarded too.
- Set `guardedPaths: ["some/path/**"]` in your settings to protect
  additional project-relative files. Edit the settings with your
  approval if pi asks to change them.
- `/tdd-workflow-supervision status` shows the supervision mode. `auto`
  uses confirmation when a UI is available and treats runs without
  a UI as unsupervised. `/tdd-workflow-supervision unsupervised` is
  useful before leaving a session unattended: guarded test files and
  outside-project edits are rejected instead of prompting. Return with
  `/tdd-workflow-supervision supervised` or `auto`.
- `/tdd-workflow-tools status` shows disabled tools;
  `/tdd-workflow-tools enable bash` allows the agent to use `bash`
  again. That changes the tool policy, not the configured check
  commands. Consider the implications before enabling shell access.

These guards apply to the agent's `edit` and `write` tools, not to
arbitrary shell commands or changes made outside pi. A guarded test edit
can still be approved interactively; the point is to keep test changes
under your control.

## 7. Optional: activate a user-prepared test

If you prefer to write a test yourself and let the agent enable it when
ready, prepare an ignored test in `tests/greeting.rs`:

```rust
#[test]
#[ignore]
fn greets_a_second_name() {
    assert_eq!(greeter::greet("Grace"), "Hello, Grace!");
}
```

Add this entry to the `settings` object in
`.pi/project-test-settings.ts`:

```ts
preparedTests: [
  {
    name: "greets a second name",
    path: "tests/greeting.rs",
    edits: [
      {
        oldText: "#[ignore]\nfn greets_a_second_name()",
        newText: "fn greets_a_second_name()",
      },
    ],
  },
],
```

The exact `oldText` must appear **once** in that file. Ask pi what is
available: it can call `list_prepared_tests` with `{}` to see the names
and paths from project settings without changing files or running checks.
It can then call `activate_test` with
`{ "name": "greets a second name" }`. Activation applies only the
configured replacement, bypasses the ordinary test-file confirmation for
that replacement, and then runs the normal checks. It does not give the
agent general permission to edit tests. If the test is already active,
invoking it again makes no change and does not trigger checks.

For larger projects you can discover prepared tests dynamically as shown
in the next section, add `guardedPaths`, or implement structured
test-output parsing. Keep fast, focused checks first so later checks
remain hidden until earlier problems are fixed. If the project is a
`jj` repository and a parsed test summary reports passing tests, the
extension can also create a new `jj` change after successful checks; the
simple configuration above does not supply such a summary (see [§11](#11-parse-a-test-summary-for-jj-checkpoints)).

For the full settings contract and a different language example,
see [the extension README](../../README.md) and [Flutter settings
example](../../examples/flutter/project-test-settings.ts).

## 8. Discover ignored Rust tests automatically (optional)

In §7, each ignored test needs a hand-written `preparedTests` entry. If
all your integration tests use the same layout — `#[test]`, immediately
followed by `#[ignore]`, immediately followed by `fn name(...)` — you can
build those entries from the files instead. Keep the test bodies under your
control; discovery only authorizes removal of the `#[ignore]` line.

In `.pi/project-test-settings.ts`, add these imports (and add
`PreparedTest` to the type import from `./workflow-helper-api`):

```ts
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path"; // merge with the existing join import
```

Add this function before `const settings`:

```ts
async function discoverIgnoredTests(
  cwd: string,
  signal?: AbortSignal,
): Promise<PreparedTest[]> {
  const tests: PreparedTest[] = [];
  const directory = join(cwd, "tests");
  const files = (await readdir(directory, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && entry.name.endsWith(".rs"))
    .map((entry) => entry.name)
    .sort();

  for (const file of files) {
    signal?.throwIfAborted();
    const path = `tests/${file}`;
    const source = await readFile(join(directory, file), "utf8");
    // Capture exactly the ignore attribute, newline, indentation, and fn header.
    const ignored = /^([ \t]*)#\[test\](\r?\n)\1(#\[ignore\]\2\1fn ([A-Za-z_][A-Za-z0-9_]*)[ \t]*\()/gm;
    for (const match of source.matchAll(ignored)) {
      const oldText = match[3];
      tests.push({
        name: `${path}::${match[4]}`,
        path,
        edits: [{
          oldText,
          newText: oldText.replace(`#[ignore]${match[2]}${match[1]}`, ""),
        }],
      });
    }
  }
  return tests;
}
```

Then add this property to the existing `settings` object **instead of**
`preparedTests`:

```ts
getPreparedTests: ({ cwd, signal }) => discoverIgnoredTests(cwd, signal),
```

For the §7 example, discovery returns
`tests/greeting.rs::greets_a_second_name` with an edit equivalent to
removing only `#[ignore]` and its newline. `list_prepared_tests {}`
shows that name before activation; pi can then call `activate_test`
with `{ "name": "tests/greeting.rs::greets_a_second_name" }`. After
activation, that test no longer matches the pattern, so it disappears
from the next listing. Both tools invoke the discovery callback when
called; it returns the **complete** list and takes precedence over any
static `preparedTests` array, even if it returns an empty list.

This example scans only top-level `tests/*.rs` files and only the exact
attribute order shown; adapt the matcher deliberately if your project uses
other Rust test layouts or `#[ignore = "reason"]`. Each generated `oldText`
must occur exactly once in its file for activation to succeed. Use stable,
unique names (here, path plus function name), and keep each plan restricted
to one project-relative file and one ignored test. `activate_test` still
validates the replacement and runs the normal checks; it does not authorize
arbitrary test edits.

## 9. Grow the project with a backlog of tests

The first two steps got a working CLI. As the project grows, **tests are
its most valuable asset**: they record the behavior you chose, give the
agent a precise next task, and protect that behavior during refactoring.
You can decide on several behaviors in advance without making them all
fail at once. Write the tests yourself, leave future tests ignored, and
activate **one at a time** when the previous cycle is green.

For this example, decide that running `greeter` with no name fails with a
usage message on stderr, while `greeter --help` succeeds and prints the
same usage message on stdout. Keep the existing CLI test in
`tests/cli.rs`, and add these two tests below it:

```rust
#[test]
#[ignore]
fn missing_name_shows_usage_on_stderr() {
    let output = Command::new(env!("CARGO_BIN_EXE_greeter"))
        .output()
        .expect("greeter should start");

    assert!(!output.status.success());
    assert_eq!(String::from_utf8(output.stderr).unwrap(), "Usage: greeter <name>\n");
}

#[test]
#[ignore]
fn help_shows_usage_on_stdout() {
    let output = Command::new(env!("CARGO_BIN_EXE_greeter"))
        .arg("--help")
        .output()
        .expect("greeter should start");

    assert!(output.status.success());
    assert_eq!(String::from_utf8(output.stdout).unwrap(), "Usage: greeter <name>\n");
}
```

Add them yourself, or review and approve the guarded test edit in pi.
With `#[ignore]`, `cargo test` compiles the tests but does not run them;
the existing tests should stay green. These are two distinct behavior
contracts, not a request to implement both at once. If you used the dynamic discovery in §8, these tests are picked up
automatically as `tests/cli.rs::missing_name_shows_usage_on_stderr`
and `tests/cli.rs::help_shows_usage_on_stdout`; use those names when
activating them below. Otherwise, add two entries to the **existing**
`preparedTests` array in `.pi/project-test-settings.ts` (or add the
array to `settings` if you skipped §7):

```ts
{
  name: "missing name shows usage",
  path: "tests/cli.rs",
  edits: [{
    oldText: "#[ignore]\nfn missing_name_shows_usage_on_stderr()",
    newText: "fn missing_name_shows_usage_on_stderr()",
  }],
},
{
  name: "help shows usage",
  path: "tests/cli.rs",
  edits: [{
    oldText: "#[ignore]\nfn help_shows_usage_on_stdout()",
    newText: "fn help_shows_usage_on_stdout()",
  }],
},
```

If you kept the §7 example, these are additional elements of that same
array. Each `oldText` must match exactly once, including its newline;
use the file's actual line endings. The agent cannot use `activate_test`
to change any other assertion or enable an unregistered test.

### Give pi the backlog as a prompt

Once the tests and settings are prepared, you can give pi a single prompt
instead of looking up each configured name yourself:

```text
List the prepared tests, then work through the missing-name and help-usage
behaviors one at a time. For each one, activate the prepared test, wait for
the automatic checks to show red, make the smallest production change to
pass, and refactor only while green. Do not edit tests or activate the next
test until all checks for the current one pass. Use the automatic feedback;
do not run the checks manually.
```

The agent calls `list_prepared_tests {}` first. It receives the current
names and paths (not test bodies or replacement plans), chooses the
missing-name test, and calls `activate_test` with that exact name. After
making it green, it can list again to find the next available test and
activate the help test. With the static `preparedTests` array, already
activated names remain listed; pi must use the cycle's progress and the
"already active" result to avoid treating them as new work. With §8's
dynamic ignored-test discovery, activated tests disappear from the next
listing. Neither tool selects the order or automatically implements the
behavior: the prompt tells the agent what to tackle and when to stop.
This keeps the next failure in focus rather than presenting the whole
backlog at once. The short check output limits noise on each edit. If you
also configure the parsed summary and `jj` checkpoint from §11, a
successful cycle lets the helper remove older workflow-check messages
from later model requests before the agent starts the next test. Without
that optional setup, the agent still works one test at a time, but old
feedback is not automatically removed from its context.

### First cycle: missing name

Ask pi: “Activate `missing name shows usage`, then make it pass with the
smallest production change. Do not activate the help test yet.” It can
call `activate_test` with `{ "name": "missing name shows usage" }` (or
`{ "name": "tests/cli.rs::missing_name_shows_usage_on_stderr" }` with §8).
Activation runs the configured checks. Expect **red**: the current
`main.rs` panics on a missing name, so stderr is not the specified usage
line. If the failure instead comes from a typo or broken setup, fix
that before changing production behavior.

Ask pi to make the no-argument case print the specified line to stderr
and exit unsuccessfully, while keeping `greeter Ada` unchanged. The
next successful edit triggers `cargo test` again. Expect **green** for
both active CLI tests and the library test, followed by formatting and
Clippy. Keep the help test ignored. If checks fail, address the reported
failure before proceeding.

Now ask for a small **refactor** while green: for example, give the usage
text a single named constant in `src/main.rs`. Verify that the automatic
checks pass after that edit too. Refactoring is not a reason to loosen
the tests; if the desired behavior changes, you decide how the test
should change.

### Second cycle: help

Only after the first cycle is green, ask pi: “Activate `help shows usage`
and implement that behavior without changing the existing tests.” It
can call `activate_test` with `{ "name": "help shows usage" }` (or
`{ "name": "tests/cli.rs::help_shows_usage_on_stdout" }` with §8).
Expect **red** again: the current program treats `--help` as a name and
prints `Hello, --help!`. Ask pi to make that flag print the usage line
to stdout and exit successfully. Once the automatic checks are green,
refactor if useful and let another check run confirm the result. The
first test stays active throughout, so it guards against regressions.
For a third behavior, prepare another ignored test and repeat:
**activate → red → minimum implementation → green → refactor → green**.
The extension runs checks and provides feedback; it does not select
which test to activate next or automatically perform the refactor.

### Keep each cycle focused

Preparing multiple tests does not require loading all their failures
into the agent's task at once. `list_prepared_tests` exposes just names
and paths; only the activated test adds a new failing requirement.
The ordered checks stop at the first failure, and `evaluateCheck`
supplies concise agent-facing feedback while the user can still see full
command output. Ask pi to work on just that failure and leave the
remaining backlog ignored until the current cycle is green.

The extension can also reduce **old workflow-check messages** sent in
later provider requests after a successful `jj` checkpoint, keeping a
short checkpoint summary and the latest workflow-check results after
it. That is conditional: it requires a `jj` repository and a valid
parsed `testSummary` from `evaluateCheck` reporting passing tests; the
simple settings in §2 do **not** provide one; [§11](#11-parse-a-test-summary-for-jj-checkpoints) adds an optional parser. Even with checkpoint
reduction, ordinary conversation and code-reading messages are not
removed by this feature. The focused one-test-at-a-time loop and
concise check output help here regardless of whether `jj` is enabled.
For a step-by-step explanation of what stays in the model's context, see
[Context management](../context-management/README.md).

## 10. Add architecture feedback to the refactor step

Imagine `greeter` has grown beyond a few files. You have a home-grown
linter that checks whether the implementation follows the project's
architecture. Its rules and implementation are outside this tutorial;
the important idea is **when** its feedback arrives. Behavioral tests
remain the most valuable asset: they specify *what* the program must do.
Architecture feedback helps you improve *how* it does it without losing
that behavior.

Suppose you already have an executable named `architecture_linter`
available on your `PATH`. In `.pi/project-test-settings.ts`, replace
the `checkCommands` declaration from §2 with this one; only the last
entry is new:

```ts
const checkCommands: CheckCommand[] = [
  {
    label: "Rust tests",
    command: "cargo",
    args: ["test"],
    timeout: 120_000,
    kind: "test",
  },
  {
    label: "Rust formatting",
    command: "cargo",
    args: ["fmt", "--all", "--", "--check"],
    timeout: 30_000,
  },
  {
    label: "Rust lint",
    command: "cargo",
    args: ["clippy", "--all-targets", "--", "-D", "warnings"],
    timeout: 120_000,
  },
  {
    label: "Architecture feedback",
    command: "architecture_linter",
    args: [],
    timeout: 30_000,
  },
];
```

This assumes `architecture_linter` exits with code 0 when satisfied and
nonzero when it finds a problem, writing useful diagnostics to stdout or
stderr. The tutorial's existing `evaluateCheck` needs **no change**:
on success it reports `Architecture feedback passed.`; on failure it
passes the linter output to the agent and stops the ordered checks.
The extension does not supply or implement the linter. If yours is a
project-local executable instead, adjust `command` to its path.

The order is now `cargo test → formatting → Clippy → architecture
feedback`. Keep behavioral tests first: the agent should address a
failing test before considering architecture advice. Changes to project
settings are guarded, so review and approve them if pi proposes them.
The extension runs the new check after successful `edit`, `write`, or
`activate_test` mutations; there is no need to ask the agent to run it
separately.

Picture the next cycle: you prepare another ignored behavior test and
ask pi to activate it. The test fails (**red**). Pi makes the smallest
production change that satisfies it (**behavioral green**). Formatting
and Clippy pass, but your architecture check reports a problem with the
new implementation. This is feedback for the **refactor** step, not a
new behavioral requirement or permission to rewrite the test. Ask pi to
improve the production code while preserving the tests. Each edit
reruns the checks from the beginning: if a test regresses, later checks
stay hidden until it passes again. When tests **and** the architecture
check pass, the cycle is complete and you can activate the next
prepared test.

The linter does not choose the design or make the refactor for you.
You own the behavioral tests and the architectural rules; pi uses the
extension's ordered feedback to tackle one problem at a time. This is
the spirit of the growing TDD loop: **red → behavioral green → safe
refactor → all checks green → next test**.

## 11. Parse a test summary for `jj` checkpoints (optional)

The minimal settings in §2 deliberately report only command success. To
let the helper create a `jj` checkpoint after green checks, it needs
actual test counts. This example parses the `test result:` lines printed
by the default, human-readable `cargo test` output. Cargo runs multiple
test binaries (including doctests), so **sum all result lines**, not just
the first. Keep the §2 `cargo test` command unchanged; do not use a custom
reporter without adjusting the parser. For production integrations,
prefer a stable machine-readable test reporter when one is available.

First, add this type to `.pi/workflow-helper-api.ts` and add the optional
field to the return type of its existing `evaluateCheck` declaration:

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

In `.pi/project-test-settings.ts`, add this function before `const settings`:

```ts
import type { WorkflowTestSummary } from "./workflow-helper-api";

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

Merge the new type import with the existing type import. Replace the
`evaluateCheck` property from §2 with:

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

On a failing command, the original diagnostics remain visible and later
checks stop; this example does not infer counts from a partial run. On a
successful command with unrecognized output, it stops rather than
inventing a passing summary. Here `skipped` counts Cargo's **ignored**
tests; `filtered out` is not a run or skipped test. The helper requires
`passed > 0`, `failed === 0`, and `passed + skipped === total` before it
will attempt `jj` automation. Zero passing tests cannot create a
checkpoint.

To see cleanup, run this in a **`jj` repository with working-copy changes**:
activate a prepared test, make it pass, and let *all* ordered checks
succeed. If `jj status`, `jj describe` (when needed), and `jj new` succeed,
the helper emits a checkpoint. Before the next model request it reduces
older workflow-check messages as described in [Context management](../context-management/README.md).
A Git-only project, a clean `jj` working copy, a failed later check, or
an unsuccessful `jj new` does not create that checkpoint. The tutorial
still works without this optional step.

