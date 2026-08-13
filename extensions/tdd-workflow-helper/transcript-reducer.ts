export type TranscriptRole = "system" | "user" | "assistant" | "tool";

export type TranscriptMessage = {
  id: string;
  role: TranscriptRole;
  text: string;
  ts: number;
  kind?: "goal" | "summary" | "test" | "lint" | "analysis";
  commandKey?: string;
  ok?: boolean;
  jjCheckpoint?: boolean;
};

const CHECKPOINT_SUMMARY = "Checkpoint: tests passed and a new jj version was created.";

/**
 * Reduces a raw transcript to the latest checkpoint plus the messages that
 * follow it.
 *
 * Rules:
 * - keep non-test messages before the checkpoint,
 * - drop tool test results before the checkpoint,
 * - replace the checkpoint message with a short summary,
 * - keep only the latest test result per command after the checkpoint,
 * - preserve the relative order of retained messages.
 */
export function reduceTranscript(messages: TranscriptMessage[]): TranscriptMessage[] {
  const checkpointIndex = findLastIndex(messages, (message) => message.jjCheckpoint === true);
  const boundaryIndex = checkpointIndex === -1 ? messages.length : checkpointIndex;
  const beforeBoundary = messages.slice(0, boundaryIndex);
  const afterBoundary = checkpointIndex === -1 ? [] : messages.slice(checkpointIndex + 1);
  const checkpoint = checkpointIndex === -1 ? undefined : messages[checkpointIndex];

  const lastGoalIndex = findLastIndex(beforeBoundary, (message) => message.role === "user" && message.kind === "goal");
  const lastSummaryIndex = findLastIndex(beforeBoundary, (message) => message.role === "assistant" && message.kind === "summary");
  const reducedBefore = beforeBoundary.filter((message, index) => {
    if (message.role === "tool" && message.kind === "test") {
      return false;
    }

    if (message.role === "user" && message.kind === "goal") {
      return index === lastGoalIndex;
    }

    if (message.role === "assistant" && message.kind === "summary") {
      return index === lastSummaryIndex;
    }

    return true;
  });
  const reducedAfter = keepOnlyLatestTestPerCommand(afterBoundary);

  return checkpoint === undefined
    ? [...reducedBefore, ...reducedAfter]
    : [
        ...reducedBefore,
        {
          ...checkpoint,
          kind: "summary" as const,
          text: CHECKPOINT_SUMMARY,
        },
        ...reducedAfter,
      ];
}

function keepOnlyLatestTestPerCommand(messages: TranscriptMessage[]): TranscriptMessage[] {
  const lastTestIndexByCommand = new Map<string, number>();

  messages.forEach((message, index) => {
    if (message.role !== "tool" || message.kind !== "test") {
      return;
    }

    const commandKey = message.commandKey ?? message.id;
    lastTestIndexByCommand.set(commandKey, index);
  });

  return messages.filter((message, index) => {
    if (message.role !== "tool" || message.kind !== "test") {
      return true;
    }

    const commandKey = message.commandKey ?? message.id;
    return lastTestIndexByCommand.get(commandKey) === index;
  });
}

function findLastIndex<T>(items: T[], predicate: (item: T) => boolean): number {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    if (predicate(items[index])) {
      return index;
    }
  }

  return -1;
}
