import { withFileMutationQueue } from "@earendil-works/pi-coding-agent";
import { readFile, writeFile } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";
import { Type } from "typebox";
import { loadProjectTestSettings } from "./project-settings";
import type { PreparedTestEdit, ProjectTestSettings } from "./types";

export const activateTestSchema = Type.Object({
  name: Type.String({ minLength: 1, description: "Name of the prepared test to activate" }),
});

function occurrenceCount(content: string, value: string): number {
  if (value === "") return 0;
  let count = 0;
  let offset = 0;
  while ((offset = content.indexOf(value, offset)) !== -1) {
    count += 1;
    offset += value.length;
  }
  return count;
}

/** Validates and applies a prepared activation plan without partially changing content. */
export function applyPreparedTestEdits(
  content: string,
  edits: PreparedTestEdit[],
): { content: string; mutated: boolean } {
  if (edits.length === 0) {
    throw new Error("A prepared test activation must contain at least one edit.");
  }

  const alreadyActive = edits.every(
    (edit) => edit.oldText !== edit.newText && occurrenceCount(content, edit.oldText) === 0 && occurrenceCount(content, edit.newText) === 1,
  );
  if (alreadyActive) {
    return { content, mutated: false };
  }

  const positionedEdits = edits.map((edit) => {
    if (edit.oldText === "" || edit.oldText === edit.newText || occurrenceCount(content, edit.oldText) !== 1) {
      throw new Error("Each prepared test activation oldText must occur exactly once.");
    }
    return { ...edit, index: content.indexOf(edit.oldText) };
  }).sort((left, right) => right.index - left.index);

  for (let index = 1; index < positionedEdits.length; index += 1) {
    const later = positionedEdits[index - 1];
    const earlier = positionedEdits[index];
    if (earlier.index + earlier.oldText.length > later.index) {
      throw new Error("Prepared test activation edits must not overlap.");
    }
  }

  const activatedContent = positionedEdits.reduce(
    (current, edit) => `${current.slice(0, edit.index)}${edit.newText}${current.slice(edit.index + edit.oldText.length)}`,
    content,
  );
  return { content: activatedContent, mutated: true };
}

type ActivationDependencies = {
  isWorkflowEnabled(): boolean;
  loadProjectTestSettings(cwd: string): Promise<ProjectTestSettings | undefined>;
  readFile(path: string, encoding: "utf8"): Promise<string>;
  writeFile(path: string, content: string, encoding: "utf8"): Promise<void>;
  withFileMutationQueue<T>(path: string, mutation: () => Promise<T>): Promise<T>;
};

const defaultActivationDependencies: ActivationDependencies = {
  isWorkflowEnabled: () => false,
  loadProjectTestSettings,
  readFile,
  writeFile,
  withFileMutationQueue,
};

function isOutsideProject(cwd: string, path: string): boolean {
  const relativePath = relative(cwd, path);
  return relativePath.startsWith("..") || isAbsolute(relativePath);
}

async function resolvePreparedTests(
  settings: ProjectTestSettings | undefined,
  cwd: string,
  signal: AbortSignal | undefined,
) {
  const preparedTests = settings?.getPreparedTests === undefined
    ? settings?.preparedTests ?? []
    : await settings.getPreparedTests({ cwd, signal });

  if (!Array.isArray(preparedTests)) {
    throw new Error("getPreparedTests must return an array of prepared tests.");
  }
  return preparedTests;
}

/** Lists the tests available to activate without exposing their replacement plans. */
export function createListPreparedTestsTool(
  dependencies: Partial<ActivationDependencies> = {},
) {
  const deps = { ...defaultActivationDependencies, ...dependencies };
  return {
    name: "list_prepared_tests",
    label: "List Prepared Tests",
    description: "List user-prepared tests available for activation by name and path.",
    promptSnippet: "List the user-prepared tests that activate_test can enable.",
    promptGuidelines: ["Use list_prepared_tests to discover available prepared-test names before calling activate_test."],
    parameters: Type.Object({}),
    async execute(
      _toolCallId: string,
      _params: Record<string, never>,
      signal: AbortSignal | undefined,
      _onUpdate: unknown,
      ctx: { cwd: string },
    ) {
      signal?.throwIfAborted();
      if (!deps.isWorkflowEnabled()) {
        throw new Error("list_prepared_tests is available only while the TDD workflow is enabled.");
      }
      const settings = await deps.loadProjectTestSettings(ctx.cwd);
      const preparedTests = await resolvePreparedTests(settings, ctx.cwd, signal);
      const tests = preparedTests.map(({ name, path }) => ({ name, path }));
      return {
        content: [{
          type: "text" as const,
          text: tests.length === 0
            ? "No prepared tests available."
            : `Prepared tests:\n${tests.map(({ name, path }) => `- ${name} (${path})`).join("\n")}`,
        }],
        details: { tests },
      };
    },
  };
}

/** Creates the narrowly scoped tool used to activate a user-prepared test. */
export function createActivateTestTool(
  dependencies: Partial<ActivationDependencies> = {},
) {
  const deps = { ...defaultActivationDependencies, ...dependencies };
  return {
    name: "activate_test",
    label: "Activate Test",
    description: "Activate one user-prepared test by its configured name.",
    promptSnippet: "Activate a user-prepared test by name without editing test files directly.",
    promptGuidelines: [
      "Use activate_test instead of edit or write when enabling a user-prepared test.",
    ],
    parameters: activateTestSchema,
    async execute(
      _toolCallId: string,
      params: { name: string },
      signal: AbortSignal | undefined,
      _onUpdate: unknown,
      ctx: { cwd: string },
    ) {
      signal?.throwIfAborted();
      if (!deps.isWorkflowEnabled()) {
        throw new Error("activate_test is available only while the TDD workflow is enabled.");
      }

      const settings = await deps.loadProjectTestSettings(ctx.cwd);
      const preparedTests = await resolvePreparedTests(settings, ctx.cwd, signal);
      const matches = preparedTests.filter((test) => test.name === params.name);
      if (matches.length !== 1) {
        const available = preparedTests.map((test) => test.name).join(", ") || "none";
        const reason = matches.length > 1 ? "is configured more than once" : "is not configured";
        throw new Error(`Prepared test ${JSON.stringify(params.name)} ${reason}. Available tests: ${available}.`);
      }

      const preparedTest = matches[0];
      const absolutePath = resolve(ctx.cwd, preparedTest.path);
      if (isOutsideProject(ctx.cwd, absolutePath)) {
        throw new Error(`Prepared test path is outside the project: ${preparedTest.path}`);
      }

      return deps.withFileMutationQueue(absolutePath, async () => {
        signal?.throwIfAborted();
        const currentContent = await deps.readFile(absolutePath, "utf8");
        const activation = applyPreparedTestEdits(currentContent, preparedTest.edits);
        if (activation.mutated) {
          await deps.writeFile(absolutePath, activation.content, "utf8");
        }

        return {
          content: [{
            type: "text" as const,
            text: activation.mutated
              ? `Activated prepared test ${JSON.stringify(params.name)} in ${preparedTest.path}.`
              : `Prepared test ${JSON.stringify(params.name)} is already active.`,
          }],
          details: {
            name: params.name,
            path: preparedTest.path,
            mutated: activation.mutated,
          },
        };
      });
    },
  };
}
