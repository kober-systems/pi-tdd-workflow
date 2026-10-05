# 7. Optional: activate a user-prepared test

[← Tutorial outline](README.md) · [Next: discover ignored tests →](08-discover-ignored-rust-tests-automatically.md)

If you prefer to write a test yourself and let the agent enable it when ready, prepare an ignored test in `tests/greeting.rs`:

```rust
#[test]
#[ignore]
fn greets_a_second_name() {
    assert_eq!(greeter::greet("Grace"), "Hello, Grace!");
}
```

Add this entry to the `settings` object in `.pi/project-test-settings.ts`:

```ts
preparedTests: [
  {
    name: "greets a second name",
    path: "tests/greeting.rs",
    edits: [{
      oldText: "#[ignore]\nfn greets_a_second_name()",
      newText: "fn greets_a_second_name()",
    }],
  },
],
```

The exact `oldText` must appear **once** in that file. Ask pi what is available: it can call `list_prepared_tests` with `{}` to see the names and paths from project settings without changing files or running checks. It can then call `activate_test` with `{ "name": "greets a second name" }`. Activation applies only the configured replacement, bypasses the ordinary test-file confirmation for that replacement, and then runs the normal checks. It does not give the agent general permission to edit tests. If the test is already active, invoking it again makes no change and does not trigger checks.

For larger projects you can discover prepared tests dynamically as shown in the next chapter, add `guardedPaths`, or implement structured test-output parsing. Keep fast, focused checks first so later checks remain hidden until earlier problems are fixed. If the project is a `jj` repository and a parsed test summary reports passing tests, the extension can also create a new `jj` change after successful checks; the simple configuration above does not supply such a summary (see [chapter 11](11-parse-a-test-summary-for-jj-checkpoints.md)).

For the full settings contract and a different language example, see [the extension README](../../README.md) and [Flutter settings example](../../examples/flutter/project-test-settings.ts).
