# 10. Add architecture feedback to the refactor step

[← Tutorial outline](README.md) · [Next: parse test summaries →](11-parse-a-test-summary-for-jj-checkpoints.md)

Imagine `greeter` has grown beyond a few files. You have a home-grown linter that checks whether the implementation follows the project's architecture. Its rules and implementation are outside this tutorial; the important idea is **when** its feedback arrives. Behavioral tests remain the most valuable asset: they specify *what* the program must do. Architecture feedback helps you improve *how* it does it without losing that behavior.

Suppose you already have an executable named `architecture_linter` available on your `PATH`. In `.pi/project-test-settings.ts`, replace the `checkCommands` declaration from [chapter 2](02-configure-the-project.md) with this one; only the last entry is new:

```ts
const checkCommands: CheckCommand[] = [
  { label: "Rust tests", command: "cargo", args: ["test"], timeout: 120_000, kind: "test" },
  { label: "Rust formatting", command: "cargo", args: ["fmt", "--all", "--", "--check"], timeout: 30_000 },
  { label: "Rust lint", command: "cargo", args: ["clippy", "--all-targets", "--", "-D", "warnings"], timeout: 120_000 },
  { label: "Architecture feedback", command: "architecture_linter", args: [], timeout: 30_000 },
];
```

This assumes `architecture_linter` exits with code 0 when satisfied and nonzero when it finds a problem, writing useful diagnostics to stdout or stderr. The existing `evaluateCheck` needs **no change**: on success it reports `Architecture feedback passed.`; on failure it passes the linter output to the agent and stops the ordered checks. The extension does not supply or implement the linter. If yours is a project-local executable instead, adjust `command` to its path.

The order is now `cargo test → formatting → Clippy → architecture feedback`. Keep behavioral tests first: the agent should address a failing test before considering architecture advice. Changes to project settings are guarded, so review and approve them if pi proposes them. The extension runs the new check after successful `edit`, `write`, or `activate_test` mutations; there is no need to ask the agent to run it separately.

Picture the next cycle: you prepare another ignored behavior test and ask pi to activate it. The test fails (**red**). Pi makes the smallest production change that satisfies it (**behavioral green**). Formatting and Clippy pass, but your architecture check reports a problem with the new implementation. This is feedback for the **refactor** step, not a new behavioral requirement or permission to rewrite the test. Ask pi to improve the production code while preserving the tests. Each edit reruns the checks from the beginning: if a test regresses, later checks stay hidden until it passes again. When tests **and** the architecture check pass, the cycle is complete and you can activate the next prepared test.

The linter does not choose the design or make the refactor for you. You own the behavioral tests and the architectural rules; pi uses the extension's ordered feedback to tackle one problem at a time. This is the spirit of the growing TDD loop: **red → behavioral green → safe refactor → all checks green → next test**.
