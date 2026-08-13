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

export type ProviderRequestPayload = {
  messages?: unknown[];
  [key: string]: unknown;
};

const CHECKPOINT_SUMMARY = "Checkpoint: tests passed and a new jj version was created.";
const CHECKPOINT_CUSTOM_TYPE = "tdd-workflow-checkpoint";
const WORKFLOW_TEST_CUSTOM_TYPES = new Set(["tdd-workflow-checks", "tdd-workflow-checks-llm", "tdd-workflow-helper-test"]);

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
    if (message.jjCheckpoint) {
      return false;
    }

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

/**
 * Reduces a provider request payload in-place shape terms by keeping only the
 * latest workflow checkpoint and the workflow messages that follow it.
 */
export function reduceProviderRequestPayload<T extends ProviderRequestPayload>(payload: T): T {
  if (!Array.isArray(payload.messages)) {
    return payload;
  }

  const reducedMessages = reduceProviderMessages(payload.messages);
  if (reducedMessages === payload.messages) {
    return payload;
  }

  return {
    ...payload,
    messages: reducedMessages,
  };
}

function reduceProviderMessages(messages: unknown[]): unknown[] {
  const checkpointIndex = findLastIndex(messages, isCheckpointMessage);
  if (checkpointIndex === -1) {
    return messages;
  }

  const beforeCheckpoint = messages.slice(0, checkpointIndex);
  const checkpoint = messages[checkpointIndex];
  const afterCheckpoint = messages.slice(checkpointIndex + 1);

  const reducedBefore = beforeCheckpoint.filter((message) => !isWorkflowTestMessage(message) && !isCheckpointMessage(message));
  const reducedCheckpoint = replaceCheckpointSummary(checkpoint);
  const reducedAfter = keepOnlyLatestWorkflowMessages(afterCheckpoint);

  return [...reducedBefore, reducedCheckpoint, ...reducedAfter];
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

function keepOnlyLatestWorkflowMessages(messages: unknown[]): unknown[] {
  const lastIndexByCustomType = new Map<string, number>();

  messages.forEach((message, index) => {
    const customType = getCustomType(message);
    if (customType === undefined || !WORKFLOW_TEST_CUSTOM_TYPES.has(customType)) {
      return;
    }

    lastIndexByCustomType.set(customType, index);
  });

  return messages.filter((message, index) => {
    const customType = getCustomType(message);
    if (customType === undefined || !WORKFLOW_TEST_CUSTOM_TYPES.has(customType)) {
      return true;
    }

    return lastIndexByCustomType.get(customType) === index;
  });
}

function replaceCheckpointSummary(message: unknown): unknown {
  if (!isPlainObject(message)) {
    return message;
  }

  return {
    ...message,
    kind: "summary",
    customType: CHECKPOINT_CUSTOM_TYPE,
    content: CHECKPOINT_SUMMARY,
    text: CHECKPOINT_SUMMARY,
    details: {
      ...(isPlainObject(message.details) ? message.details : {}),
      tddWorkflowCheckpoint: true,
    },
  };
}

function isCheckpointMessage(message: unknown): boolean {
  return getCustomType(message) === CHECKPOINT_CUSTOM_TYPE || getDetails(message)?.tddWorkflowCheckpoint === true || (isPlainObject(message) && message.jjCheckpoint === true);
}

function isWorkflowTestMessage(message: unknown): boolean {
  const customType = getCustomType(message);
  if (customType !== undefined && WORKFLOW_TEST_CUSTOM_TYPES.has(customType)) {
    return true;
  }

  return getDetails(message)?.tddWorkflowChecks !== undefined;
}

function getCustomType(message: unknown): string | undefined {
  if (!isPlainObject(message) || typeof message.customType !== "string") {
    return undefined;
  }

  return message.customType;
}

function getDetails(message: unknown): Record<string, unknown> | undefined {
  if (!isPlainObject(message) || !isPlainObject(message.details)) {
    return undefined;
  }

  return message.details;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function findLastIndex<T>(items: T[], predicate: (item: T) => boolean): number {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    if (predicate(items[index])) {
      return index;
    }
  }

  return -1;
}
