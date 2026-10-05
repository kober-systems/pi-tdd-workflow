# Tutorial: build a Rust CLI with the TDD workflow helper

This tutorial shows how to use and configure the `tdd-workflow-helper`
extension in a **separate Rust project**. You will build a dependency-free
`greeter` CLI in two test-driven steps: first a library function, then a
command-line interface.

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

You need Rust/Cargo, pi, and a local checkout of this package. The commands
assume an interactive pi session so you can approve guarded changes. The
tutorial uses only the Rust standard library; the `.ts` files configure pi,
not the Rust program.

## Chapters

1. [Create the project and load the extension](01-create-project-and-load-the-extension.md)
2. [Configure the project](02-configure-the-project.md)
3. [Check that the workflow is active](03-check-that-the-workflow-is-active.md)
4. [Red → green: test the library](04-red-to-green-test-the-library.md)
5. [Red → green: test the CLI](05-red-to-green-test-the-cli.md)
6. [Understand the safeguards](06-understand-the-safeguards.md)
7. [Optional: activate a user-prepared test](07-activate-a-user-prepared-test.md)
8. [Discover ignored Rust tests automatically (optional)](08-discover-ignored-rust-tests-automatically.md)
9. [Grow the project with a backlog of tests](09-grow-the-project-with-a-backlog-of-tests.md)
10. [Add architecture feedback to the refactor step](10-add-architecture-feedback-to-the-refactor-step.md)
11. [Parse a test summary for `jj` checkpoints (optional)](11-parse-a-test-summary-for-jj-checkpoints.md)
