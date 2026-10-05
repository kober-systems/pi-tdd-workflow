# 9. Grow the project with a backlog of tests

[← Tutorial outline](README.md) · [Next: architecture feedback →](10-add-architecture-feedback-to-the-refactor-step.md)

The first two steps got a working CLI. As the project grows, **tests are its most valuable asset**: they record the behavior you chose, give the agent a precise next task, and protect that behavior during refactoring. You can decide on several behaviors in advance without making them all fail at once. Write the tests yourself, leave future tests ignored, and activate **one at a time** when the previous cycle is green.

For this example, decide that running `greeter` with no name fails with a usage message on stderr, while `greeter --help` succeeds and prints the same usage message on stdout. Keep the existing CLI test in `tests/cli.rs`, and add these two tests below it:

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

Add them yourself, or review and approve the guarded test edit in pi. With `#[ignore]`, `cargo test` compiles the tests but does not run them; the existing tests should stay green. These are two distinct behavior contracts, not a request to implement both at once. If you used the dynamic discovery in [chapter 8](08-discover-ignored-rust-tests-automatically.md), these tests are picked up automatically as `tests/cli.rs::missing_name_shows_usage_on_stderr` and `tests/cli.rs::help_shows_usage_on_stdout`; use those names when activating them below. Otherwise, add two entries to the **existing** `preparedTests` array in `.pi/project-test-settings.ts` (or add the array to `settings` if you skipped chapter 7):

```ts
{
  name: "missing name shows usage",
  path: "tests/cli.rs",
  edits: [{ oldText: "#[ignore]\nfn missing_name_shows_usage_on_stderr()", newText: "fn missing_name_shows_usage_on_stderr()" }],
},
{
  name: "help shows usage",
  path: "tests/cli.rs",
  edits: [{ oldText: "#[ignore]\nfn help_shows_usage_on_stdout()", newText: "fn help_shows_usage_on_stdout()" }],
},
```

If you kept the chapter 7 example, these are additional elements of that same array. Each `oldText` must match exactly once, including its newline; use the file's actual line endings. The agent cannot use `activate_test` to change any other assertion or enable an unregistered test.

## Give pi the backlog as a prompt

Once the tests and settings are prepared, you can give pi a single prompt instead of looking up each configured name yourself:

```text
List the prepared tests, then work through the missing-name and help-usage
behaviors one at a time. For each one, activate the prepared test, wait for
the automatic checks to show red, make the smallest production change to
pass, and refactor only while green. Do not edit tests or activate the next
test until all checks for the current one pass. Use the automatic feedback;
do not run the checks manually.
```

The agent calls `list_prepared_tests {}` first. It receives the current names and paths (not test bodies or replacement plans), chooses the missing-name test, and calls `activate_test` with that exact name. After making it green, it can list again to find the next available test and activate the help test. With static `preparedTests`, activated names remain listed; pi must use the cycle's progress and the “already active” result to avoid treating them as new work. With dynamic ignored-test discovery, activated tests disappear from the next listing. Neither tool selects the order or automatically implements the behavior: the prompt tells the agent what to tackle and when to stop.

This keeps the next failure in focus rather than presenting the whole backlog at once. If you also configure the parsed summary and `jj` checkpoint from [chapter 11](11-parse-a-test-summary-for-jj-checkpoints.md), a successful cycle lets the helper remove older workflow-check messages from later model requests before the agent starts the next test. Without that optional setup, the agent still works one test at a time, but old feedback is not automatically removed from its context.

## First cycle: missing name

Ask pi: “Activate `missing name shows usage`, then make it pass with the smallest production change. Do not activate the help test yet.” It can call `activate_test` with `{ "name": "missing name shows usage" }` (or `{ "name": "tests/cli.rs::missing_name_shows_usage_on_stderr" }` with chapter 8). Activation runs the configured checks. Expect **red**: the current `main.rs` panics on a missing name, so stderr is not the specified usage line. If the failure instead comes from a typo or broken setup, fix that before changing production behavior.

Ask pi to make the no-argument case print the specified line to stderr and exit unsuccessfully, while keeping `greeter Ada` unchanged. The next successful edit triggers `cargo test` again. Expect **green** for both active CLI tests and the library test, followed by formatting and Clippy. Keep the help test ignored. If checks fail, address the reported failure before proceeding.

Now ask for a small **refactor** while green: for example, give the usage text a single named constant in `src/main.rs`. Verify that the automatic checks pass after that edit too. Refactoring is not a reason to loosen the tests; if the desired behavior changes, you decide how the test should change.

## Second cycle: help

Only after the first cycle is green, ask pi: “Activate `help shows usage` and implement that behavior without changing the existing tests.” It can call `activate_test` with `{ "name": "help shows usage" }` (or `{ "name": "tests/cli.rs::help_shows_usage_on_stdout" }` with chapter 8). Expect **red** again: the current program treats `--help` as a name and prints `Hello, --help!`. Ask pi to make that flag print the usage line to stdout and exit successfully. Once the automatic checks are green, refactor if useful and let another check run confirm the result. The first test stays active throughout, so it guards against regressions. For a third behavior, prepare another ignored test and repeat: **activate → red → minimum implementation → green → refactor → green**.

## Keep each cycle focused

Preparing multiple tests does not require loading all their failures into the agent's task at once. `list_prepared_tests` exposes just names and paths; only the activated test adds a new failing requirement. The ordered checks stop at the first failure, and `evaluateCheck` supplies concise agent-facing feedback while the user can still see full command output. Ask pi to work on just that failure and leave the remaining backlog ignored until the current cycle is green.

The extension can also reduce **old workflow-check messages** sent in later provider requests after a successful `jj` checkpoint, keeping a short checkpoint summary and the latest workflow-check results after it. That requires a `jj` repository and a valid parsed `testSummary` reporting passing tests; the simple settings in chapter 2 do **not** provide one; [chapter 11](11-parse-a-test-summary-for-jj-checkpoints.md) adds an optional parser. Even with checkpoint reduction, ordinary conversation and code-reading messages are not removed. For details, see [Context management](../context-management/README.md).
