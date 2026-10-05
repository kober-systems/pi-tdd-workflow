# 8. Discover ignored Rust tests automatically (optional)

[← Tutorial outline](README.md) · [Next: grow a test backlog →](09-grow-the-project-with-a-backlog-of-tests.md)

In [chapter 7](07-activate-a-user-prepared-test.md), each ignored test needs a hand-written `preparedTests` entry. If all your integration tests use the same layout — `#[test]`, immediately followed by `#[ignore]`, immediately followed by `fn name(...)` — you can build those entries from the files instead. Keep the test bodies under your control; discovery only authorizes removal of the `#[ignore]` line.

In `.pi/project-test-settings.ts`, add these imports (and add `PreparedTest` to the type import from `./workflow-helper-api`):

```ts
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path"; // merge with the existing join import
```

Add this function before `const settings`:

```ts
async function discoverIgnoredTests(cwd: string, signal?: AbortSignal): Promise<PreparedTest[]> {
  const tests: PreparedTest[] = [];
  const directory = join(cwd, "tests");
  const files = (await readdir(directory, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && entry.name.endsWith(".rs"))
    .map((entry) => entry.name).sort();

  for (const file of files) {
    signal?.throwIfAborted();
    const path = `tests/${file}`;
    const source = await readFile(join(directory, file), "utf8");
    const ignored = /^([ \t]*)#\[test\](\r?\n)\1(#\[ignore\]\2\1fn ([A-Za-z_][A-Za-z0-9_]*)[ \t]*\()/gm;
    for (const match of source.matchAll(ignored)) {
      const oldText = match[3];
      tests.push({ name: `${path}::${match[4]}`, path, edits: [{
        oldText,
        newText: oldText.replace(`#[ignore]${match[2]}${match[1]}`, ""),
      }] });
    }
  }
  return tests;
}
```

Then add this property to the existing `settings` object **instead of** `preparedTests`:

```ts
getPreparedTests: ({ cwd, signal }) => discoverIgnoredTests(cwd, signal),
```

For the chapter 7 example, discovery returns `tests/greeting.rs::greets_a_second_name` with an edit equivalent to removing only `#[ignore]` and its newline. `list_prepared_tests {}` shows that name before activation; pi can then call `activate_test` with `{ "name": "tests/greeting.rs::greets_a_second_name" }`. After activation, that test no longer matches the pattern, so it disappears from the next listing. Both tools invoke the discovery callback when called; it returns the **complete** list and takes precedence over any static `preparedTests` array, even if it returns an empty list.

This example scans only top-level `tests/*.rs` files and only the exact attribute order shown; adapt the matcher deliberately if your project uses other Rust test layouts or `#[ignore = "reason"]`. Each generated `oldText` must occur exactly once in its file for activation to succeed. Use stable, unique names (here, path plus function name), and keep each plan restricted to one project-relative file and one ignored test. `activate_test` still validates the replacement and runs the normal checks; it does not authorize arbitrary test edits.
