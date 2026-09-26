# Context management with the TDD workflow helper

TDD keeps a developer's cognitive load manageable: choose one behavior, see
one failing test, make it pass, then refactor while the tests protect the
behavior. You do not have to hold the entire backlog of requirements and
failures in your head at once. The TDD workflow helper applies a similar idea
to the LLM's context window. In this sense, context engineering and managing
cognitive load are closely related: both benefit from a focused next task,
ordered feedback, concise summaries, and checkpoints.

This guide explains what the helper does during a session. For a working
project setup and a red/green walkthrough, start with the [Rust CLI
tutorial](../tutorial/README.md).

## 1. Work on one test at a time

Prepare future tests as ignored tests, then activate only the next one with
`activate_test`. The active failure tells the agent what to do now; the other
requirements stay in the backlog. After the edit, the helper runs the
project's configured checks in order. It stops at the first failure, so a
failing test does not compete for attention with formatting or lint feedback.
When the test passes, later checks become visible. This keeps both the human
and the model focused on the current red → green → refactor cycle.

## 2. Keep each check result small for the model

In `.pi/project-test-settings.ts`, `evaluateCheck` selects the output that the
agent receives for each check. For example, report a passing summary or the
first useful failure rather than repeating an entire test log. The helper
sends that evaluated output to the LLM but keeps the **full command output**
in user-visible feedback. If you use `formatCommandOutput`, raw output is
limited to its last 4,000 characters; it is not a substitute for a concise
project-specific parser. With an interactive UI, if raw output exceeds that
limit, the helper can also offer an editor for manually filtering what the
agent receives.

Checks run again after each successful `edit`, `write`, or test activation
that changes a file. Without cleanup, repeated check results can crowd later
provider requests even when the agent is already working on a new test.

## 3. Use a successful `jj` change as a checkpoint

If project settings return a valid parsed `testSummary` with passing tests
and no failures, and the project is a `jj` repository with working-copy
changes, the helper can describe the current change and run `jj new` after
all ordered checks succeed. A successful `jj new` emits a workflow checkpoint:

```text
Checkpoint: tests passed and a new jj version was created.
```

For example, after the CLI test passes, that checkpoint marks a clean place
to start the next test. The [tutorial's minimal settings](../tutorial/README.md#2-configure-the-project)
do **not** return a `testSummary`, so they do not create this checkpoint.
Passing checks alone, without a successful `jj new`, do not trigger the
transcript cleanup described below.

## 4. Reduce old workflow feedback before the next provider request

Before sending a later request to the model, the helper looks for the **latest**
workflow checkpoint in the outgoing messages. If it finds one, it:

1. Removes older workflow-check messages, including check results attached to
   earlier mutation tool results, and older checkpoint messages.
2. Replaces the latest checkpoint message with the short summary above.
3. Keeps only the latest standalone message of each workflow-check type after
   that checkpoint, preserving the order of what remains. Mutation tool
   results after the checkpoint are not deduplicated.

For example, after several edits and another successful `jj new`, the model
need not read all the old Cargo runs again. It still gets the current
conversation, the checkpoint summary, and recent workflow feedback. The
helper does **not** discard ordinary conversation, code-reading results, or
other non-workflow messages. It filters the outgoing provider request; this
is not a general session reset or a replacement for pi's compaction. Without
a checkpoint, this request-time reduction leaves the messages unchanged.

Use the one-test-at-a-time loop and concise `evaluateCheck` output even if
your project does not use `jj`. Those tools reduce the amount of distracting
feedback immediately; checkpoint reduction additionally prevents old workflow
results from accumulating in later model requests.
