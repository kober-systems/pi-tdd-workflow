import type { ProjectTestSettings } from "../types";

export type FakeExecResult = {
  code: number;
  killed: boolean;
  stdout: string;
  stderr: string;
};

export type FakeExecCall = {
  command: string;
  args: string[];
  options?: unknown;
};

export type FakeContext = ReturnType<typeof createFakeContext>;

export type FakeMessage = {
  customType?: string;
  content?: unknown;
  display?: boolean;
  details?: { userFeedback?: unknown } & Record<string, unknown>;
};

export type FakeMessageOptions = {
  deliverAs?: string;
};

export function execResult(overrides: Partial<FakeExecResult> & { commandOutput?: string } = {}): FakeExecResult {
  return {
    code: overrides.code ?? 0,
    killed: overrides.killed ?? false,
    stdout: overrides.stdout ?? overrides.commandOutput ?? "",
    stderr: overrides.stderr ?? "",
  };
}

export function createFakePi(results: FakeExecResult[]): { pi: { exec(command: string, args: string[], options?: unknown): Promise<FakeExecResult> }; calls: FakeExecCall[] } {
  const calls: FakeExecCall[] = [];
  return {
    calls,
    pi: {
      exec: async (command: string, args: string[], options?: unknown) => {
        calls.push({ command, args, options });
        return results.shift() ?? execResult();
      },
    },
  };
}

export function createFakeContext(
  cwd: string,
  options: { hasUI?: boolean; confirmResult?: boolean; customResult?: unknown; editorResult?: string } = {},
) {
  const statuses: Array<{ key: string; value: string }> = [];
  const notifications: Array<{ message: string; level: string }> = [];
  const confirmations: Array<{ title: string; message: string }> = [];
  const customPrompts: Array<{ overlay?: boolean; overlayOptions?: unknown }> = [];
  const editorPrompts: string[] = [];
  const editorTitles: string[] = [];
  return {
    cwd,
    hasUI: options.hasUI ?? true,
    signal: undefined,
    statuses,
    notifications,
    confirmations,
    customPrompts,
    editorPrompts,
    editorTitles,
    ui: {
      setStatus: (key: string, value: string): void => {
        statuses.push({ key, value });
      },
      notify: (message: string, level: string): void => {
        notifications.push({ message, level });
      },
      confirm: async (title: string, message: string) => {
        confirmations.push({ title, message });
        return options.confirmResult ?? true;
      },
      custom: async <T>(factory: unknown, customOptions?: { overlay?: boolean; overlayOptions?: unknown }) => {
        customPrompts.push(customOptions ?? {});
        void factory;
        return options.customResult as T;
      },
      editor: async (title: string, text: string) => {
        editorTitles.push(title);
        editorPrompts.push(text);
        return options.editorResult;
      },
    },
  };
}

export function createFakeRegistrationPi() {
  const commands = new Map<string, { description: string; handler: unknown }>();
  const eventHandlers = new Map<string, unknown[]>();
  const messageRenderers = new Map<string, unknown>();
  const tools = new Map<string, { name: string }>();
  return {
    commands,
    eventHandlers,
    messageRenderers,
    tools,
    pi: {
      registerCommand: (name: string, command: { description: string; handler: unknown }) => commands.set(name, command),
      registerTool: (tool: { name: string }) => tools.set(tool.name, tool),
      on: (eventName: string, handler: unknown) => {
        eventHandlers.set(eventName, [...(eventHandlers.get(eventName) ?? []), handler]);
      },
      registerMessageRenderer: (type: string, renderer: unknown) => messageRenderers.set(type, renderer),
      getActiveTools: () => [],
      setActiveTools: (_tools: string[]): void => undefined,
      sendMessage: (_message: FakeMessage, _messageOptions?: FakeMessageOptions): void => undefined,
      exec: async (_command: string, _args: string[], _options?: unknown) => execResult(),
    },
  };
}

export function createFakeExtensionPi(options: { activeTools?: string[]; execResults?: FakeExecResult[] } = {}) {
  let activeTools = [...(options.activeTools ?? [])];
  const sentMessages: Array<{ message: FakeMessage; options?: FakeMessageOptions }> = [];
  const activeToolHistory: string[][] = [];
  const execFake = createFakePi(options.execResults ?? []);

  return {
    ...execFake,
    sentMessages,
    activeToolHistory,
    pi: {
      ...execFake.pi,
      getActiveTools: () => activeTools,
      setActiveTools: (tools: string[]) => {
        activeTools = [...tools];
        activeToolHistory.push([...tools]);
      },
      sendMessage: (message: FakeMessage, messageOptions?: FakeMessageOptions): void => {
        sentMessages.push({ message, options: messageOptions });
      },
    },
    get activeTools() {
      return activeTools;
    },
  };
}

export function lastStatusValue(ctx: { statuses: Array<{ value: string }> }): string {
  return ctx.statuses[ctx.statuses.length - 1]?.value ?? "";
}

export function documentedWorkflowSettings(): ProjectTestSettings {
  return {
    checkCommands: [
      { label: "unit tests", command: "unit", args: [], timeout: 1000, kind: "test" },
      { label: "lint", command: "lint", args: [], timeout: 1000, kind: "lint" },
    ],
    isProjectRepository: () => true,
    evaluateCheck: ({ check, stdout, stderr, ok, formatCommandOutput }) => {
      if (stdout.includes("FAIL")) {
        return {
          output: "test 3: something went wrong",
          testSummary: { passed: 4, failed: 1, skipped: 0, total: 5 },
          continueChecks: false,
          stopReason: "test 3: something went wrong",
        };
      }
      if (stdout.includes("PARSE_FAIL")) {
        return {
          output: "Could not parse test output",
          testSummary: { passed: 0, failed: 1, skipped: 0, total: 1, msg: "parse error" },
          continueChecks: false,
          stopReason: "Could not parse test output",
        };
      }
      if (stdout.includes("STOP")) {
        return {
          output: "This passed, but later checks are intentionally hidden.",
          testSummary: { passed: 1, failed: 0, skipped: 0, total: 1 },
          continueChecks: false,
          stopReason: "Project asked to stop before later checks.",
        };
      }
      return {
        output: ok ? `${check.label} accepted ${stdout}` : formatCommandOutput(stdout, stderr),
        testSummary: check.kind === "test" ? { passed: ok ? 1 : 0, failed: ok ? 0 : 1, skipped: 0, total: 1 } : undefined,
        continueChecks: ok,
      };
    },
  };
}
