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

export type ProjectTestSettings = {
  checkCommands: CheckCommand[];
  guardedPaths?: string[];
  preparedTests?: Array<{
    name: string;
    path: string;
    edits: Array<{ oldText: string; newText: string }>;
  }>;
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
return a `testSummary` in `evaluateCheck` (see the [configuration
skill](../../../../skills/project-test-settings/SKILL.md)). `cargo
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

The exact `oldText` must appear **once** in that file. Ask pi to
activate the prepared test by name, or have it call `activate_test`
with `{ "name": "greets a second name" }`. The tool applies only the
configured replacement, bypasses the ordinary test-file confirmation for
that replacement, and then runs the normal checks. It does not give the
agent general permission to edit tests. If the test is already active,
invoking it again makes no change and does not trigger checks.

For larger projects you can return prepared tests dynamically with
`getPreparedTests`, add `guardedPaths`, or implement structured
test-output parsing. Keep fast, focused checks first so later checks
remain hidden until earlier problems are fixed. If the project is a
`jj` repository and a parsed test summary reports passing tests, the
extension can also create a new `jj` change after successful checks; the
simple configuration above does not supply such a summary.

For the full settings contract and a different language example,
see [the extension README](../../README.md) and [Flutter settings
example](../../examples/flutter/project-test-settings.ts).

## 8. Grow the project with a backlog of tests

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
contracts, not a request to implement both at once. Add two entries to
the **existing** `preparedTests` array in
`.pi/project-test-settings.ts` (or add the array to `settings` if you
skipped §7):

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

### First cycle: missing name

Ask pi: “Activate `missing name shows usage`, then make it pass with the
smallest production change. Do not activate the help test yet.” It can
call `activate_test` with `{ "name": "missing name shows usage" }`.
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
can call `activate_test` with `{ "name": "help shows usage" }`.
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
into the agent's task at once. Only the activated test adds a new failing
requirement. The ordered checks stop at the first failure, and
`evaluateCheck` supplies concise agent-facing feedback while the user
can still see full command output. Ask pi to work on just that failure
and leave the remaining backlog ignored until you are ready.

The extension can also reduce **old workflow-check messages** sent in
later provider requests after a successful `jj` checkpoint, keeping a
short checkpoint summary and the latest workflow-check results after
it. That is conditional: it requires a `jj` repository and a valid
parsed `testSummary` from `evaluateCheck` reporting passing tests; the
simple settings in §2 do **not** provide one. Even with checkpoint
reduction, ordinary conversation and code-reading messages are not
removed by this feature. The focused one-test-at-a-time loop and
concise check output help here regardless of whether `jj` is enabled.

## 9. Add architecture feedback to the refactor step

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

