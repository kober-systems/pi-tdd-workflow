# pi-tdd-workflow-helper

Pi package that bundles:

- the `tdd-workflow-helper` extension,
- the `tdd-workflow` skill,
- the `project-test-settings` skill.

The extension is language agnostic. Add `.pi/project-test-settings.ts` to each
project to adapt the workflow to that project's language, toolchain, framework,
test runner, and output format.

**New to the extension?** Follow the [Rust CLI tutorial](extensions/tdd-workflow-helper/docs/tutorial/README.md) for a complete setup and TDD walkthrough. See the [context management guide](extensions/tdd-workflow-helper/docs/context-management/README.md) for how the helper keeps workflow feedback focused, or the [extension README](extensions/tdd-workflow-helper/README.md) for a quick reference.

## Install locally

From the repository root:

```bash
pi install .
```

To install it for only the current project settings, use:

```bash
pi install -l .
```

## Contents

The package owns the source files so there is one source of truth during
development:

```text
extensions/tdd-workflow-helper/
  index.ts
  README.md
  docs/tutorial/README.md
  docs/context-management/README.md
  examples/flutter/project-test-settings.ts
  tests/self-tests.ts
skills/tdd-workflow/
  SKILL.md
skills/project-test-settings/
  SKILL.md
```

For development in this repository, `.pi/settings.json` loads the extension and skills from their source directories.

## Tool

```text
list_prepared_tests {}
activate_test { "name": "<configured prepared test>" }
```

`list_prepared_tests` shows the names and paths available for activation. Both tools are available only while the TDD workflow is enabled.

Prepared tests and their exact activation replacements are declared with `preparedTests`, or returned dynamically by `getPreparedTests`, in `.pi/project-test-settings.ts`.

## Commands

```text
/tdd-workflow [on|off|status]
/tdd-workflow-supervision [auto|supervised|unsupervised|status]
/tdd-workflow-tools [status|disable <tool>|enable <tool>]
/tdd-workflow-checks
/tdd-workflow-helper-test
```
