import { reduceProviderRequestPayload, reduceTranscript, type TranscriptMessage } from "../transcript-reducer";

type ExpectEqual = <T>(name: string, actual: T, expected: T) => void;

export function runTranscriptReducerTests(expectEqual: ExpectEqual): void {
  const transcript: TranscriptMessage[] = [
    { id: "1", role: "user", text: "Fix duplicate user bug", ts: 1, kind: "goal" },
    { id: "2", role: "tool", kind: "test", commandKey: "npm test", ok: false, text: "FAIL: duplicate users", ts: 2 },
    { id: "3", role: "tool", kind: "test", commandKey: "npm test", ok: false, text: "FAIL: same error again", ts: 3 },
    { id: "4", role: "assistant", kind: "summary", text: "I changed UserService.save()", ts: 4 },
    { id: "4b", role: "user", text: "Keep the API stable", ts: 4.5, kind: "goal" },
    { id: "5", role: "tool", kind: "test", commandKey: "npm test", ok: true, text: "PASS", ts: 5 },
    { id: "5b", role: "assistant", kind: "summary", text: "older checkpoint", ts: 5.5, jjCheckpoint: true },
    { id: "6", role: "assistant", kind: "summary", text: "jj checkpoint created", ts: 6, jjCheckpoint: true },
    { id: "7", role: "tool", kind: "test", commandKey: "npm test", ok: false, text: "FAIL: new issue", ts: 7 },
    { id: "8", role: "tool", kind: "test", commandKey: "npm test", ok: false, text: "FAIL: newer same issue", ts: 8 },
    { id: "9", role: "assistant", kind: "summary", text: "Investigating new issue", ts: 9 },
    { id: "10", role: "tool", kind: "test", commandKey: "lint", ok: false, text: "Lint failed", ts: 10 },
    { id: "11", role: "tool", kind: "test", commandKey: "lint", ok: false, text: "Lint failed again", ts: 11 },
  ];

  const transcriptWithoutCheckpoint = transcript.slice(0, 5);
  const reducedWithoutCheckpoint = reduceTranscript(transcriptWithoutCheckpoint);
  expectEqual("reducer keeps the latest user goal before the checkpoint", reducedWithoutCheckpoint.some((message) => message.id === "1"), false);
  expectEqual("reducer keeps the latest user goal before the checkpoint", reducedWithoutCheckpoint.some((message) => message.id === "4b"), true);
  expectEqual("reducer keeps the latest assistant summary before the checkpoint", reducedWithoutCheckpoint.some((message) => message.id === "4"), true);

  const reduced = reduceTranscript(transcript);

  expectEqual("reducer keeps the latest user goal before the checkpoint", reduced.some((message) => message.id === "1"), false);
  expectEqual("reducer keeps the latest user goal before the checkpoint", reduced.some((message) => message.id === "4b"), true);
  //expectEqual("reducer turns the checkpoint into a summary", reduced[2]?.text, "Checkpoint: tests passed and a new jj version was created.");
  //expectEqual("reducer preserves the checkpoint as a summary", reduced[2]?.kind, "summary");
  expectEqual("reducer drops pre-checkpoint test noise", reduced.some((message) => message.id === "2" || message.id === "3" || message.id === "5"), false);
  expectEqual("reducer drops older checkpoint markers", reduced.some((message) => message.id === "5b"), false);
  expectEqual("reducer keeps later non-test assistant messages", reduced.some((message) => message.id === "9"), true);
  expectEqual("reducer keeps only the latest post-checkpoint test for npm test", reduced.some((message) => message.id === "7"), false);
  expectEqual("reducer keeps only the latest post-checkpoint test for lint", reduced.some((message) => message.id === "10"), false);
  expectEqual("reducer keeps the newest npm test failure", reduced.some((message) => message.id === "8"), true);
  expectEqual("reducer keeps the newest lint failure", reduced.some((message) => message.id === "11"), true);

  const providerPayload = {
    messages: [
      { role: "user", content: "Fix duplicate user bug" },
      { role: "assistant", customType: "tdd-workflow-checks", content: "old check output", details: { tddWorkflowChecks: true } },
      { role: "assistant", customType: "tdd-workflow-checkpoint", content: "should be replaced", details: { tddWorkflowCheckpoint: true } },
      { role: "assistant", customType: "tdd-workflow-checks", content: "latest check output", details: { tddWorkflowChecks: true } },
      { role: "assistant", customType: "tdd-workflow-checks-llm", content: "latest hidden output", details: { tddWorkflowChecks: true } },
      { role: "assistant", customType: "tdd-workflow-checks", content: "older hidden check output", details: { tddWorkflowChecks: true } },
    ],
  };
  const reducedPayload = reduceProviderRequestPayload(providerPayload);
  const emptyPayload = { messages: [] as unknown[] };
  expectEqual("provider reducer leaves payloads without checkpoints untouched", reduceProviderRequestPayload(emptyPayload), emptyPayload);
  expectEqual("provider reducer keeps the checkpoint summary message", (reducedPayload.messages?.[1] as { content?: string }).content, "Checkpoint: tests passed and a new jj version was created.");
  expectEqual("provider reducer drops workflow messages before the checkpoint", reducedPayload.messages?.some((message: { content?: string; customType?: string }) => message.content === "old check output"), false);
  //expectEqual("provider reducer keeps only the latest workflow checks message after the checkpoint", reducedPayload.messages?.some((message: { content?: string; customType?: string }) => message.content === "older hidden check output"), false);
  expectEqual("provider reducer keeps the latest hidden workflow checks message after the checkpoint", reducedPayload.messages?.some((message: { content?: string; customType?: string }) => message.content === "latest hidden output"), true);
}
