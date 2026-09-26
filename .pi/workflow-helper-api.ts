/** Validation command executed after each successful file mutation. Commands run in order and stop at the first failure. */
export type CheckCommand = {
  label: string;
  command: string;
  args: string[];
  timeout: number;
  /** Optional project-defined metadata used by external settings. */
  kind?: string;
};

/** Generic test result counters consumed by the workflow automation. */
export type WorkflowTestSummary = {
  passed: number;
  failed: number;
  skipped: number;
  total: number;
  /** Optional additional information about summary parsing or test execution. */
  msg?: string;
};

/** Result returned by project settings after a workflow command finishes. */
export type CheckEvaluation = {
  output: string;
  testSummary?: WorkflowTestSummary;
  /** Set to false to stop before later checks even when the command itself passed. */
  continueChecks?: boolean;
  stopReason?: string;
};

/** One exact replacement authorized for a user-prepared test activation. */
export type PreparedTestEdit = {
  oldText: string;
  newText: string;
};

/** A disabled test that the activate_test tool may activate by name. */
export type PreparedTest = {
  name: string;
  path: string;
  edits: PreparedTestEdit[];
};

/** Context provided when a project dynamically discovers prepared tests. */
export type PreparedTestsContext = {
  cwd: string;
  signal?: AbortSignal;
};

/** Project-specific test and validation behavior loaded from `.pi/project-test-settings.ts`. */
export type ProjectTestSettings = {
  /** Ordered checks; later commands are hidden until earlier commands pass. */
  checkCommands: CheckCommand[];
  /** Additional project-relative glob patterns that require user confirmation before edits. */
  guardedPaths?: string[];
  /** Static user-prepared disabled tests that activate_test may enable without a confirmation prompt. */
  preparedTests?: PreparedTest[];
  /** Dynamically returns the complete prepared-test list. Takes precedence over preparedTests when defined. */
  getPreparedTests?(args: PreparedTestsContext): PreparedTest[] | Promise<PreparedTest[]>;
  isProjectRepository(cwd: string): boolean;
  evaluateCheck(args: {
    check: CheckCommand;
    stdout: string;
    stderr: string;
    ok: boolean;
    formatCommandOutput(stdout: string, stderr: string): string;
  }): CheckEvaluation;
  runSelfTests?(): string;
};
