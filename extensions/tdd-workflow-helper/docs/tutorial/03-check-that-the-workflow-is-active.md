# 3. Check that the workflow is active

[← Tutorial outline](README.md) · [Next: test the library →](04-red-to-green-test-the-library.md)

Start pi in `greeter`, then enter:

```text
/tdd-workflow status
```

Expect `TDD workflow checks are enabled.` because the settings file exists and the repository predicate matches. The `bash` tool is disabled by default while the workflow is on; the extension itself still runs the configured Cargo commands. You can explicitly rerun the configured checks with:

```text
/tdd-workflow-checks
```

This is useful before the first edit or after changing something outside pi. Successful agent `edit`/`write` calls run the checks automatically; don't run the same checks separately just to get red/green feedback. You can turn automatic checks off with `/tdd-workflow off` and back on with `/tdd-workflow on`. Turning them on manually does **not** create a missing settings file.
