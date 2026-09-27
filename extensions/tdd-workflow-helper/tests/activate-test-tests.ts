import { applyPreparedTestEdits, createActivateTestTool, createListPreparedTestsTool } from "../activate-test";

type ExpectEqual = <T>(name: string, actual: T, expected: T) => void;

export async function runActivateTestTests(expectEqual: ExpectEqual): Promise<void> {
  const activation = applyPreparedTestEdits(
    'test.skip("rejects expired tokens", () => {});\n',
    [{
      oldText: 'test.skip("rejects expired tokens",',
      newText: 'test("rejects expired tokens",',
    }],
  );
  expectEqual(
    "prepared test activation applies the configured exact replacement",
    activation.content,
    'test("rejects expired tokens", () => {});\n',
  );
  expectEqual("prepared test activation reports a mutation", activation.mutated, true);

  const alreadyActive = applyPreparedTestEdits(
    'test("rejects expired tokens", () => {});\n',
    [{
      oldText: 'test.skip("rejects expired tokens",',
      newText: 'test("rejects expired tokens",',
    }],
  );
  expectEqual("already-active prepared tests are idempotent", alreadyActive.mutated, false);

  let ambiguousError = "";
  try {
    applyPreparedTestEdits("test.skip(\"a\");\ntest.skip(\"a\");", [
      { oldText: 'test.skip("a")', newText: 'test("a")' },
    ]);
  } catch (error) {
    ambiguousError = error instanceof Error ? error.message : String(error);
  }
  expectEqual("ambiguous activation replacements are rejected", ambiguousError.includes("exactly once"), true);

  let fileContent = 'test.skip("rejects expired tokens", () => {});\n';
  let writtenContent = "";
  let writeCount = 0;
  const tool = createActivateTestTool({
    isWorkflowEnabled: () => true,
    loadProjectTestSettings: async () => ({
      preparedTests: [{
        name: "rejects expired tokens",
        path: "tests/auth.test.ts",
        edits: [{
          oldText: 'test.skip("rejects expired tokens",',
          newText: 'test("rejects expired tokens",',
        }],
      }],
    } as never),
    readFile: async () => fileContent,
    writeFile: async (_path, content) => {
      writeCount += 1;
      writtenContent = content;
      fileContent = content;
    },
    withFileMutationQueue: async (_path, mutation) => mutation(),
  });
  const result = await tool.execute(
    "activation-call",
    { name: "rejects expired tokens" },
    undefined,
    undefined,
    { cwd: "/repo" },
  );
  expectEqual("activate_test writes the activated test", writtenContent, 'test("rejects expired tokens", () => {});\n');
  expectEqual("activate_test reports the activated test name", result.details.name, "rejects expired tokens");
  expectEqual("activate_test reports that it mutated the file", result.details.mutated, true);

  const repeatedResult = await tool.execute(
    "activation-call",
    { name: "rejects expired tokens" },
    undefined,
    undefined,
    { cwd: "/repo" },
  );
  expectEqual("repeated activate_test calls report an already-active test", repeatedResult.details.mutated, false);
  expectEqual("repeated activate_test calls do not rewrite the file", writeCount, 1);

  let unknownError = "";
  try {
    await tool.execute("activation-call", { name: "unknown" }, undefined, undefined, { cwd: "/repo" });
  } catch (error) {
    unknownError = error instanceof Error ? error.message : String(error);
  }
  expectEqual("unknown activation names list configured tests", unknownError.includes("rejects expired tokens"), true);

  let dynamicContent = 'it.skip("loads a profile", () => {});\n';
  const dynamicTool = createActivateTestTool({
    isWorkflowEnabled: () => true,
    loadProjectTestSettings: async () => ({
      preparedTests: [{ name: "stale static test", path: "tests/stale.test.ts", edits: [] }],
      getPreparedTests: async ({ cwd }) => [{
        name: `loads a profile in ${cwd}`,
        path: "tests/profile.test.ts",
        edits: [{ oldText: 'it.skip("loads a profile",', newText: 'it("loads a profile",' }],
      }],
    } as never),
    readFile: async () => dynamicContent,
    writeFile: async (_path, content) => {
      dynamicContent = content;
    },
    withFileMutationQueue: async (_path, mutation) => mutation(),
  });
  const dynamicResult = await dynamicTool.execute(
    "dynamic-activation-call",
    { name: "loads a profile in /repo" },
    undefined,
    undefined,
    { cwd: "/repo" },
  );
  expectEqual("getPreparedTests can dynamically provide the activation list", dynamicResult.details.mutated, true);
  expectEqual("getPreparedTests receives the project cwd", dynamicContent, 'it("loads a profile", () => {});\n');

  const emptyDynamicTool = createActivateTestTool({
    isWorkflowEnabled: () => true,
    loadProjectTestSettings: async () => ({
      preparedTests: [{ name: "static fallback", path: "tests/static.test.ts", edits: [] }],
      getPreparedTests: () => [],
    } as never),
  });
  let emptyDynamicError = "";
  try {
    await emptyDynamicTool.execute("empty-dynamic-call", { name: "static fallback" }, undefined, undefined, { cwd: "/repo" });
  } catch (error) {
    emptyDynamicError = error instanceof Error ? error.message : String(error);
  }
  expectEqual("an empty dynamic list does not fall back to preparedTests", emptyDynamicError.includes("Available tests: none"), true);

  const invalidDynamicTool = createActivateTestTool({
    isWorkflowEnabled: () => true,
    loadProjectTestSettings: async () => ({ getPreparedTests: () => undefined } as never),
  });
  let invalidDynamicError = "";
  try {
    await invalidDynamicTool.execute("invalid-dynamic-call", { name: "anything" }, undefined, undefined, { cwd: "/repo" });
  } catch (error) {
    invalidDynamicError = error instanceof Error ? error.message : String(error);
  }
  expectEqual("invalid dynamic list results are rejected clearly", invalidDynamicError.includes("must return an array"), true);

  const listTool = createListPreparedTestsTool({
    isWorkflowEnabled: () => true,
    loadProjectTestSettings: async () => ({
      preparedTests: [{ name: "stale static test", path: "tests/stale.test.ts", edits: [] }],
      getPreparedTests: async ({ cwd }) => [{
        name: `loads a profile in ${cwd}`,
        path: "tests/profile.test.ts",
        edits: [{ oldText: "disabled", newText: "enabled" }],
      }],
    } as never),
  });
  const listed = await listTool.execute("list-call", {}, undefined, undefined, { cwd: "/repo" });
  expectEqual("list_prepared_tests uses dynamic discovery instead of static fallback", listed.content[0].text, "Prepared tests:\n- loads a profile in /repo (tests/profile.test.ts)");
  expectEqual("list_prepared_tests returns names for activation", listed.details.tests[0].name, "loads a profile in /repo");
  expectEqual("list_prepared_tests does not expose activation edits", listed.content[0].text.includes("disabled"), false);

  const staticListTool = createListPreparedTestsTool({
    isWorkflowEnabled: () => true,
    loadProjectTestSettings: async () => ({
      preparedTests: [{ name: "rejects expired tokens", path: "tests/auth.test.ts", edits: [] }],
    } as never),
  });
  const staticList = await staticListTool.execute("list-call", {}, undefined, undefined, { cwd: "/repo" });
  expectEqual("list_prepared_tests supports static settings", staticList.content[0].text, "Prepared tests:\n- rejects expired tokens (tests/auth.test.ts)");

  const emptyListTool = createListPreparedTestsTool({
    isWorkflowEnabled: () => true,
    loadProjectTestSettings: async () => ({ preparedTests: [], getPreparedTests: () => [] } as never),
  });
  const emptyList = await emptyListTool.execute("list-call", {}, undefined, undefined, { cwd: "/repo" });
  expectEqual("list_prepared_tests handles empty discovery", emptyList.content[0].text, "No prepared tests available.");

  const disabledListTool = createListPreparedTestsTool({ isWorkflowEnabled: () => false });
  let disabledListError = "";
  try {
    await disabledListTool.execute("list-call", {}, undefined, undefined, { cwd: "/repo" });
  } catch (error) {
    disabledListError = error instanceof Error ? error.message : String(error);
  }
  expectEqual("list_prepared_tests rejects calls while workflow is disabled", disabledListError.includes("workflow is enabled"), true);

  const disabledTool = createActivateTestTool({ isWorkflowEnabled: () => false });
  let disabledError = "";
  try {
    await disabledTool.execute("activation-call", { name: "anything" }, undefined, undefined, { cwd: "/repo" });
  } catch (error) {
    disabledError = error instanceof Error ? error.message : String(error);
  }
  expectEqual("activate_test rejects calls while the workflow is disabled", disabledError.includes("workflow is enabled"), true);
}
