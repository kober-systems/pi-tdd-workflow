import { resolve } from "node:path";
import { buildWorkflowCheckFeedback, formatWorkflowCheckSummary, runWorkflowChecksWithSettings, shouldContinueWorkflowChecks } from "../checks";
import {
  formatDisabledWorkflowTools,
  parseSupervisionModeCommand,
  parseWorkflowToggleAction,
  parseWorkflowToolCommand,
} from "../commands";
import { createJjChangeIfNeeded } from "../jj";
import { createReadToolOverride, formatDirectoryReadOutput } from "../read-tool";
import { guardedMutationRejectionMessage, mutationGuardReason, resolveMutationTargetPath } from "../mutation-guard";
import { formatCommandOutput, formatFullCommandOutput } from "../output";
import { loadProjectTestSettings } from "../project-settings";
import { createFakeContext, createFakePi, documentedWorkflowSettings, execResult, lastStatusValue } from "./fake-utils";
import { runActivateTestTests } from "./activate-test-tests";
import { runIndexRegistrationTests } from "./index-registration-tests";
import { runTranscriptReducerTests } from "./transcript-reducer-tests";
import { runWorkflowControllerTests } from "./workflow-controller-tests";
import { runWorkflowRendererTests } from "./workflow-renderer-tests";

/** Runs fast unit tests for the extension's pure formatting/parsing logic. */
export async function runSelfTests(cwd: string): Promise<string> {
  const [expectEqual, assertionCount] = createExpectEqual();
  // command parsing
  expectEqual("toggle defaults to status so users can inspect without changing state", parseWorkflowToggleAction(""), "status");
  expectEqual("toggle parses enable alias", parseWorkflowToggleAction("enable"), "on");
  expectEqual("toggle parses activate alias", parseWorkflowToggleAction("activated"), "on");
  expectEqual("toggle parses deactivate alias", parseWorkflowToggleAction("deactivate"), "off");
  expectEqual("toggle parses disable alias", parseWorkflowToggleAction("disabled"), "off");
  expectEqual("toggle rejects unknown action", parseWorkflowToggleAction("maybe"), undefined);
  expectEqual("tool policy defaults to status so users can inspect disabled tools", parseWorkflowToolCommand("")?.action, "status");
  expectEqual("tool policy parses disable", parseWorkflowToolCommand("disable bash")?.action, "disable");
  expectEqual("tool policy parses deny alias", parseWorkflowToolCommand("deny bash")?.action, "disable");
  expectEqual("tool policy parses remove alias", parseWorkflowToolCommand("remove bash")?.action, "disable");
  expectEqual("tool policy parses enable tool", parseWorkflowToolCommand("allow bash")?.tool, "bash");
  expectEqual("tool policy parses add alias", parseWorkflowToolCommand("add bash")?.action, "enable");
  expectEqual("tool policy rejects incomplete mutation", parseWorkflowToolCommand("disable"), undefined);
  expectEqual("tool policy rejects ambiguous mutation", parseWorkflowToolCommand("disable bash edit"), undefined);
  expectEqual("tool policy formats empty list", formatDisabledWorkflowTools(new Set()), "none");
  expectEqual(
    "directory read formatter adds a directory comment",
    formatDirectoryReadOutput("src", [
      { name: "alpha.ts", isDirectory: false },
      { name: "nested", isDirectory: true },
    ]),
    "# This is a directory, not a file: src\n\nalpha.ts\nnested/",
  );
  const directoryRead = createReadToolOverride("/repo", {
    fs: {
      stat: async () => ({ isDirectory: () => true }),
      readdir: async () => [
        { name: "beta.ts", isDirectory: () => false },
        { name: "alpha", isDirectory: () => true },
      ],
    },
    readTool: {
      execute: async () => {
        throw new Error("directory reads should not delegate");
      },
    },
  });
  const directoryResult = await directoryRead.execute("tool-call", { path: "src" }, undefined, undefined, createFakeContext("/repo") as never);
  expectEqual(
    "read override lists directory contents",
    directoryResult.content[0].text,
    "# This is a directory, not a file: src\n\nalpha/\nbeta.ts",
  );
  const delegatedReads: string[] = [];
  const fileRead = createReadToolOverride("/repo", {
    fs: {
      stat: async () => ({ isDirectory: () => false }),
      readdir: async () => {
        throw new Error("file reads should not readdir");
      },
    },
    readTool: {
      execute: async (_toolCallId, params) => {
        delegatedReads.push(params.path);
        return { content: [{ type: "text", text: "file contents" }], details: {} };
      },
    },
  });
  const fileResult = await fileRead.execute("tool-call", { path: "@lib/main.ts" }, undefined, undefined, createFakeContext("/repo") as never);
  expectEqual("read override strips leading @ before delegating", delegatedReads[0], "lib/main.ts");
  expectEqual("read override preserves delegated file output", fileResult.content[0].text, "file contents");
  const fallbackReads: string[] = [];
  const fallbackRead = createReadToolOverride("/repo", {
    fs: {
      stat: async () => {
        throw new Error("missing path");
      },
      readdir: async () => [],
    },
    readTool: {
      execute: async (_toolCallId, params) => {
        fallbackReads.push(params.path);
        return { content: [{ type: "text", text: "fallback file output" }], details: {} };
      },
    },
  });
  const fallbackResult = await fallbackRead.execute("tool-call", { path: "missing.txt" }, undefined, undefined, createFakeContext("/repo") as never);
  expectEqual("read override falls back to the original implementation on non-directories", fallbackReads[0], "missing.txt");
  expectEqual("read override preserves fallback output", fallbackResult.content[0].text, "fallback file output");
  expectEqual("tool policy parses unsupervised", parseSupervisionModeCommand("unsupervised")?.action, "unsupervised");
  expectEqual("tool policy formats sorted names for stable status text", formatDisabledWorkflowTools(new Set(["write", "bash", "edit"])), "bash, edit, write");
  expectEqual("supervision mode defaults to status", parseSupervisionModeCommand("")?.action, "status");
  expectEqual("supervision mode parses unsupervised", parseSupervisionModeCommand("unsupervised")?.action, "unsupervised");
  expectEqual("supervision mode parses common typo", parseSupervisionModeCommand("unsuperwised")?.action, "unsupervised");
  expectEqual("supervision mode parses supervised", parseSupervisionModeCommand("supervised")?.action, "supervised");
  expectEqual("supervision mode parses auto", parseSupervisionModeCommand("auto")?.action, "auto");
  expectEqual("supervision mode rejects unknown action", parseSupervisionModeCommand("maybe"), undefined);

  // output formatting
  expectEqual("full command output explains silent commands", formatFullCommandOutput("", ""), "<no output>");
  expectEqual("full command output preserves stdout", formatFullCommandOutput("hello\n", ""), "hello");
  expectEqual("full command output preserves stderr", formatFullCommandOutput("", "warn\n"), "warn");
  expectEqual("full command output keeps stdout before stderr", formatFullCommandOutput("out\n", "err\n"), "out\nerr");
  const longOutput = `${"a".repeat(20000)}tail`;
  expectEqual("LLM command output truncates old content", formatCommandOutput(longOutput, "").startsWith("... truncated"), true);
  expectEqual("LLM command output keeps the newest output tail", formatCommandOutput(longOutput, "").endsWith("tail"), true);

  // project modification guard
  expectEqual("mutation target ignores non-object input", resolveMutationTargetPath("/repo", "not an object"), undefined);
  expectEqual("mutation target ignores missing path", resolveMutationTargetPath("/repo", {}), undefined);
  expectEqual("mutation target ignores blank path", resolveMutationTargetPath("/repo", { path: "   " }), undefined);
  expectEqual("mutation target resolves project-relative paths", resolveMutationTargetPath("/repo", { path: "lib/main.dart" }), resolve("/repo/lib/main.dart"));
  expectEqual("mutation target preserves absolute paths", resolveMutationTargetPath("/repo", { path: "/tmp/file.txt" }), resolve("/tmp/file.txt"));
  expectEqual("mutation target strips pi attachment marker", resolveMutationTargetPath("/repo", { path: "@lib/main.dart" }), resolve("/repo/lib/main.dart"));
  expectEqual("project path guard allows lib file", mutationGuardReason("/repo", "/repo/lib/main.dart"), undefined);
  expectEqual(
    "project path guard catches outside file",
    mutationGuardReason("/repo", "/tmp/file.txt"),
    "modify file outside the project directory: /tmp/file.txt",
  );
  expectEqual(
    "project path guard catches test file",
    mutationGuardReason("/repo", "/repo/test/foo_test.dart"),
    "modify guarded test file: test/foo_test.dart",
  );
  expectEqual(
    "project path guard catches top-level test directory itself",
    mutationGuardReason("/repo", "/repo/test"),
    "modify guarded test file: test",
  );
  expectEqual(
    "project path guard catches top-level tests directory itself",
    mutationGuardReason("/repo", "/repo/tests"),
    "modify guarded test file: tests",
  );
  expectEqual(
    "project path guard catches project test settings",
    mutationGuardReason("/repo", "/repo/.pi/project-test-settings.ts"),
    "modify guarded project test settings file: .pi/project-test-settings.ts",
  );
  expectEqual(
    "project path guard does not catch nested extension tests by default",
    mutationGuardReason("/repo", "/repo/extensions/helper/tests/self-tests.ts"),
    undefined,
  );
  expectEqual(
    "project path guard catches configured extension tests",
    mutationGuardReason("/repo", "/repo/extensions/helper/tests/self-tests.ts", ["extensions/**/tests/**"]),
    "modify configured guarded file: extensions/helper/tests/self-tests.ts",
  );
  expectEqual(
    "project path guard supports simple configured globs",
    mutationGuardReason("/repo", "/repo/package.json", ["*.json"]),
    "modify configured guarded file: package.json",
  );
  expectEqual(
    "project path guard leaves non-matching configured globs alone",
    mutationGuardReason("/repo", "/repo/package.json", ["*.ts"]),
    undefined,
  );
  // TODO test different reaction in supervised and unsupervised mode
  expectEqual(
    "test modification rejection gives implementation guidance",
    guardedMutationRejectionMessage("modify guarded test file: test/foo_test.dart"),
    "Modification of tests rejected. Implement them instead. If not possible cleanly add a note in test_suggestions.adoc and go on with the other tests.",
  );
  expectEqual(
    "configured test modification rejection gives implementation guidance",
    guardedMutationRejectionMessage("modify configured guarded file: extensions/helper/tests/self-tests.ts"),
    "Modification of tests rejected. Implement them instead. If not possible cleanly add a note in test_suggestions.adoc and go on with the other tests.",
  );
  expectEqual(
    "outside project rejection forbids retries",
    guardedMutationRejectionMessage("modify file outside the project directory: /tmp/file.txt"),
    "Modifications outside the project are not permitted. Do not try it again.",
  );
  expectEqual(
    "project settings rejection explains the specific guarded reason",
    guardedMutationRejectionMessage("modify guarded project test settings file: .pi/project-test-settings.ts"),
    "Modification rejected because this path is guarded: modify guarded project test settings file: .pi/project-test-settings.ts",
  );
  expectEqual(
    "guarded rejection can carry a user note",
    guardedMutationRejectionMessage("modify guarded test file: test/foo_test.dart", "Please keep this API stable."),
    "Modification of tests rejected. Implement them instead. If not possible cleanly add a note in test_suggestions.adoc and go on with the other tests.\nUser note: Please keep this API stable.",
  );

  // workflow feedback
  const feedback = buildWorkflowCheckFeedback({
    label: "example check",
    ok: true,
    code: 0,
    killed: false,
    evaluatedOutput: "filtered output",
    commandOutput: "full output",
  });
  expectEqual("workflow check LLM feedback is filtered", feedback.llmSection.includes("filtered output"), true);
  expectEqual("workflow check LLM feedback hides full output", feedback.llmSection.includes("full output"), false);
  expectEqual("workflow check user feedback includes summary label", feedback.userSection.includes("Summary"), true);
  expectEqual("workflow check user feedback includes test function output label", feedback.userSection.includes("Test function output"), true);
  expectEqual("workflow check user feedback is full", feedback.userSection.includes("full output"), true);
  expectEqual(
    "workflow check summary formats test counts",
    formatWorkflowCheckSummary({ passed: 1, failed: 0, skipped: 0, total: 1 }, false),
    "Tests: 1 passed, 0 failed, 0 skipped",
  );
  expectEqual(
    "workflow check summary includes additional message",
    formatWorkflowCheckSummary({ passed: 0, failed: 1, skipped: 0, total: 1, msg: "parse error" }, true),
    "Tests: 0 passed, 1 failed, 0 skipped — parse error",
  );
  expectEqual(
    "workflow checks continue after a passing command",
    shouldContinueWorkflowChecks({ ok: true, testSummary: { passed: 1, failed: 0, skipped: 0, total: 1 } }),
    true,
  );
  expectEqual(
    "workflow checks stop after a failing command exit",
    shouldContinueWorkflowChecks({ ok: false }),
    false,
  );
  expectEqual(
    "workflow checks stop after a failing test summary",
    shouldContinueWorkflowChecks({ ok: true, testSummary: { passed: 0, failed: 1, skipped: 0, total: 1 } }),
    false,
  );
  expectEqual(
    "workflow checks honor explicit project stop",
    shouldContinueWorkflowChecks({ ok: true, continueChecks: false }),
    false,
  );

  // workflow check orchestration
  const missingSettingsCtx = createFakeContext("/repo");
  const missingSettingsFeedback = await runWorkflowChecksWithSettings(createFakePi([]).pi, missingSettingsCtx as never, undefined);
  expectEqual("workflow checks explain missing project settings", missingSettingsFeedback.summaryFeedback.includes("Project test settings not found"), true);
  expectEqual("workflow checks mark missing settings as failed", lastStatusValue(missingSettingsCtx).startsWith("checks: failed"), true);

  const passingPi = createFakePi([
    execResult({ stdout: "PASS unit" }),
    execResult({ stdout: "PASS lint" }),
    execResult({ stdout: "The working copy has no changes.\n" }),
  ]);
  const passingCtx = createFakeContext("/repo");
  const passingFeedback = await runWorkflowChecksWithSettings(passingPi.pi, passingCtx as never, documentedWorkflowSettings());
  expectEqual("workflow checks run ordered commands before jj bookkeeping", passingPi.calls.map((call) => call.command).join(","), "unit,lint,jj");
  expectEqual("workflow checks summarize the latest parsed test result", passingFeedback.summaryFeedback, "Tests: 1 passed, 0 failed, 0 skipped");

  const manuallyFilteredOutput = "PASS unit\nonly the relevant failure details";
  const longCheckOutput = `${"noise\n".repeat(3500)}${manuallyFilteredOutput}`;
  const manualFilterCtx = createFakeContext("/repo", { editorResult: manuallyFilteredOutput });
  const manualFilterPi = createFakePi([
    execResult({ stdout: longCheckOutput }),
    execResult({ stdout: "PASS lint" }),
    execResult({ stdout: "The working copy has no changes.\n" }),
  ]);
  const manualFilterFeedback = await runWorkflowChecksWithSettings(manualFilterPi.pi, manualFilterCtx as never, documentedWorkflowSettings());
  expectEqual("truncated workflow output is opened in the editor", manualFilterCtx.editorPrompts.length, 1);
  expectEqual(
    "editor title reports total characters and limit",
    manualFilterCtx.editorTitles[0],
    `Filter workflow check output ${longCheckOutput.length.toLocaleString("en-US")} chars (limit 20,000)`,
  );
  expectEqual("manually filtered workflow output is sent to the LLM", manualFilterFeedback.llmFeedback.includes(manuallyFilteredOutput), true);
  expectEqual("manual filtering does not alter user-visible full output", manualFilterFeedback.userFeedback.includes(longCheckOutput.slice(0, 20)), true);

  const unchangedFilterCtx = createFakeContext("/repo", { editorResult: longCheckOutput });
  const unchangedFilterPi = createFakePi([execResult({ stdout: longCheckOutput })]);
  const unchangedFilterFeedback = await runWorkflowChecksWithSettings(unchangedFilterPi.pi, unchangedFilterCtx as never, {
    ...documentedWorkflowSettings(),
    checkCommands: [{ label: "unit tests", command: "unit", args: [], timeout: 1000, kind: "test" }],
    evaluateCheck: ({ stdout, stderr, ok, formatCommandOutput }) => ({
      output: formatCommandOutput(stdout, stderr),
      testSummary: { passed: ok ? 1 : 0, failed: ok ? 0 : 1, skipped: 0, total: 1 },
      continueChecks: ok,
    }),
  });
  expectEqual("accepting unchanged editor content keeps automatic truncation", unchangedFilterFeedback.llmFeedback.includes("... truncated"), true);
  expectEqual("workflow checks mark all-passing checks as passed", lastStatusValue(passingCtx).startsWith("checks: passed"), true);

  const failingCommandPi = createFakePi([execResult({ code: 1, stderr: "compiler error" })]);
  const failingCommandFeedback = await runWorkflowChecksWithSettings(failingCommandPi.pi, createFakeContext("/repo") as never, documentedWorkflowSettings());
  expectEqual("workflow checks stop after a command exits unsuccessfully", failingCommandPi.calls.length, 1);
  expectEqual("workflow checks show stop reason after command failure", failingCommandFeedback.llmFeedback.includes("Fix checks in order"), true);

  const failingSummaryPi = createFakePi([execResult({ stdout: "FAIL test 3: something went wrong" })]);
  const failingSummaryFeedback = await runWorkflowChecksWithSettings(failingSummaryPi.pi, createFakeContext("/repo") as never, documentedWorkflowSettings());
  expectEqual("workflow checks stop when parsed test summary reports failures", failingSummaryPi.calls.length, 1);
  expectEqual("workflow checks show failing test error before summary", failingSummaryFeedback.summaryFeedback, "test 3: something went wrong\n\nTests: 4 passed, 1 failed, 0 skipped");

  const parseFailurePi = createFakePi([execResult({ stdout: "PARSE_FAIL" })]);
  const parseFailureFeedback = await runWorkflowChecksWithSettings(parseFailurePi.pi, createFakeContext("/repo") as never, documentedWorkflowSettings());
  expectEqual("workflow checks stop when parsing fails", parseFailurePi.calls.length, 1);
  expectEqual("workflow checks report parsing failures before the summary", parseFailureFeedback.summaryFeedback, "Could not parse test output\n\nTests: 0 passed, 1 failed, 0 skipped — parse error");

  const explicitStopPi = createFakePi([execResult({ stdout: "STOP after this passed command" })]);
  const explicitStopFeedback = await runWorkflowChecksWithSettings(explicitStopPi.pi, createFakeContext("/repo") as never, documentedWorkflowSettings());
  expectEqual("workflow checks honor project-defined progressive disclosure stops", explicitStopPi.calls.length, 1);
  expectEqual("workflow checks report the project-defined stop reason", explicitStopFeedback.llmFeedback.includes("Project asked to stop before later checks."), true);

  const killedPi = createFakePi([execResult({ code: 124, killed: true, stderr: "timeout" })]);
  const killedFeedback = await runWorkflowChecksWithSettings(killedPi.pi, createFakeContext("/repo") as never, documentedWorkflowSettings());
  expectEqual("workflow checks document killed commands in feedback", killedFeedback.llmFeedback.includes("Exit code: 124 (timed out/killed)"), true);

  // jj change management
  expectEqual("jj change creation waits for an actual passing test summary", await createJjChangeIfNeeded(createFakePi([]).pi, createFakeContext(cwd) as never, undefined), undefined);
  expectEqual("jj change creation does not run after failed tests", await createJjChangeIfNeeded(createFakePi([]).pi, createFakeContext(cwd) as never, { passed: 1, failed: 1, skipped: 0, total: 2 }), undefined);
  expectEqual("jj change creation does not run when totals are inconsistent", await createJjChangeIfNeeded(createFakePi([]).pi, createFakeContext(cwd) as never, { passed: 1, failed: 0, skipped: 0, total: 2 }), undefined);
  const jjStatusFailure = await createJjChangeIfNeeded(createFakePi([execResult({ commandOutput: "status failed", code: 1, stderr: "not a jj repo" })]).pi, createFakeContext(cwd) as never, { passed: 1, failed: 0, skipped: 0, total: 1 });
  expectEqual("jj change creation reports status failures", jjStatusFailure?.includes("jj status --no-pager"), true);
  const noChangesPi = createFakePi([execResult({ stdout: "The working copy has no changes.\n" })]);
  expectEqual("jj change creation leaves clean working copies alone", await createJjChangeIfNeeded(noChangesPi.pi, createFakeContext(cwd) as never, { passed: 1, failed: 0, skipped: 0, total: 1 }), undefined);
  const jjLogFailure = await createJjChangeIfNeeded(createFakePi([execResult({ stdout: "M file\n" }), execResult({ code: 1, stderr: "log failed" })]).pi, createFakeContext(cwd) as never, { passed: 1, failed: 0, skipped: 0, total: 1 });
  expectEqual("jj change creation reports description lookup failures", jjLogFailure?.includes("jj log -r @ --no-graph -T description"), true);
  const describePi = createFakePi([execResult({ stdout: "M file\n" }), execResult({ stdout: "\n" }), execResult(), execResult({ stdout: "created new change" })]);
  const describedChange = await createJjChangeIfNeeded(describePi.pi, createFakeContext(cwd) as never, { passed: 2, failed: 0, skipped: 1, total: 3 });
  expectEqual("jj change creation describes anonymous passing changes", describePi.calls.map((call) => call.args.join(" ")).includes("describe -m Tests: 2 passed, 0 failed, 1 skipped"), true);
  expectEqual("jj change creation reports the description it wrote", describedChange?.includes("Description: Tests: 2 passed, 0 failed, 1 skipped"), true);
  const existingDescriptionPi = createFakePi([execResult({ stdout: "M file\n" }), execResult({ stdout: "Keep my description\n" }), execResult({ stdout: "created new change" })]);
  const preservedDescription = await createJjChangeIfNeeded(existingDescriptionPi.pi, createFakeContext(cwd) as never, { passed: 1, failed: 0, skipped: 0, total: 1 });
  expectEqual("jj change creation preserves existing descriptions", preservedDescription?.includes("Existing description preserved: Keep my description"), true);
  expectEqual("jj change creation skips describe when a description already exists", existingDescriptionPi.calls.some((call) => call.args[0] === "describe"), false);

  await runActivateTestTests(expectEqual);
  await runWorkflowControllerTests(expectEqual);
  await runIndexRegistrationTests(expectEqual);
  runTranscriptReducerTests(expectEqual);
  await runWorkflowRendererTests(expectEqual);

  const projectTestSettings = await loadProjectTestSettings(cwd);
  const projectSettingsResult = await Promise.resolve(projectTestSettings?.runSelfTests?.());
  return [`TDD workflow helper self-tests passed (${assertionCount()} assertions).`, projectSettingsResult]
    .filter(Boolean)
    .join("\n");
}

/** Helper function: Create an assert function that counts the number of assertions
*/
function createExpectEqual(): [<T>(name: string, actual: T, expected: T) => void, () => number] {
  let assertionCount = 0;
  return [
    <T>(name: string, actual: T, expected: T): void => {
      assertionCount += 1;
      if (actual !== expected) {
        throw new Error(`${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
      }
    },
    () => assertionCount,
  ];
}


