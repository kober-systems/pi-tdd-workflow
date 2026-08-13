import { isAbsolute, relative, resolve } from "node:path";
import { matchesKey, truncateToWidth } from "@earendil-works/pi-tui";

/** Escapes a literal string for use inside a regular expression. */
function escapeRegex(value: string): string {
  return value.replace(/[.+^${}()|[\]\\]/g, "\\$&");
}

/** Returns whether a project-relative path matches a small glob subset: `*` and `**`. */
function matchesGuardedPathPattern(relativePath: string, pattern: string): boolean {
  const normalizedPattern = pattern.replace(/\\/g, "/").replace(/^\.\//, "");
  const expression = normalizedPattern
    .split("**")
    .map((part) => escapeRegex(part).replace(/\*/g, "[^/]*"))
    .join(".*");

  return new RegExp(`^${expression}$`).test(relativePath);
}

/** Returns whether a resolved path points outside the current project directory. */
function isOutsideProjectDirectory(cwd: string, absolutePath: string): boolean {
  const relativePath = relative(cwd, absolutePath);
  return relativePath === "" ? false : relativePath.startsWith("..") || isAbsolute(relativePath);
}

/** Returns a normalized project-relative path for a resolved path. */
function projectRelativePath(cwd: string, absolutePath: string): string {
  return relative(cwd, absolutePath).replace(/\\/g, "/");
}

/** Returns whether a resolved path points into a guarded top-level test directory. */
function isInGuardedTestDirectory(cwd: string, absolutePath: string): boolean {
  const relativePath = projectRelativePath(cwd, absolutePath);
  return (
    relativePath === "test" ||
    relativePath.startsWith("test/") ||
    relativePath === "tests" ||
    relativePath.startsWith("tests/")
  );
}

/** Returns whether a resolved path is the project-local workflow settings file. */
function isProjectTestSettingsFile(cwd: string, absolutePath: string): boolean {
  return projectRelativePath(cwd, absolutePath) === ".pi/project-test-settings.ts";
}

/** Extracts and resolves the target file path from built-in edit/write tool input. */
export function resolveMutationTargetPath(cwd: string, input: unknown): string | undefined {
  if (input === null || typeof input !== "object" || !("path" in input)) {
    return undefined;
  }

  const rawPath = (input as { path?: unknown }).path;
  if (typeof rawPath !== "string" || rawPath.trim() === "") {
    return undefined;
  }

  return resolve(cwd, rawPath.startsWith("@") ? rawPath.slice(1) : rawPath);
}

const TEST_MODIFICATION_REJECTION_MESSAGE =
  "Modification of tests rejected. Implement them instead. If not possible cleanly add a note in test_suggestions.adoc and go on with the other tests.";

const OUTSIDE_PROJECT_REJECTION_MESSAGE =
  "Modifications outside the project are not permitted. Do not try it again.";

function appendUserNote(message: string, userNote: string | undefined): string {
  const note = userNote?.trim();
  return note === undefined || note === "" ? message : `${message}\nUser note: ${note}`;
}

/** Builds the rejection message required when a guarded mutation cannot be confirmed. */
export function guardedMutationRejectionMessage(reason: string, userNote?: string): string {
  const guardedPath = reason.split(": ").slice(1).join(": ");
  if (
    reason.startsWith("modify guarded test file:") ||
    guardedPath === "test" ||
    guardedPath.startsWith("test/") ||
    guardedPath === "tests" ||
    guardedPath.startsWith("tests/") ||
    guardedPath.includes("/test/") ||
    guardedPath.includes("/tests/")
  ) {
    return appendUserNote(TEST_MODIFICATION_REJECTION_MESSAGE, userNote);
  }
  if (reason.startsWith("modify file outside the project directory:")) {
    return appendUserNote(OUTSIDE_PROJECT_REJECTION_MESSAGE, userNote);
  }

  return appendUserNote(`Modification rejected because this path is guarded: ${reason}`, userNote);
}

class GuardedMutationNotePrompt {
  private note = "";

  constructor(
    private readonly reason: string,
    private readonly theme: { fg(color: string, text: string): string },
    private readonly done: (value: string | null) => void,
  ) {}

  handleInput(data: string): void {
    if (matchesKey(data, "escape") || matchesKey(data, "ctrl+c")) {
      this.done(null);
      return;
    }
    if (matchesKey(data, "return")) {
      this.done(this.note.trim() === "" ? null : this.note.trim());
      return;
    }
    if (matchesKey(data, "backspace")) {
      this.note = this.note.slice(0, -1);
      return;
    }
    if (data.length === 1 && data.charCodeAt(0) >= 32) {
      this.note += data;
    }
  }

  render(width: number): string[] {
    const lines = [
      this.theme.fg("accent", "Reject with a message"),
      "",
      truncateToWidth(`Reason: ${this.reason}`, width, "...", true),
      "",
      truncateToWidth(`> ${this.note}`, width, "...", true),
      "",
      this.theme.fg("dim", "Enter = submit • Esc = skip"),
    ];
    return lines.map((line) => truncateToWidth(line, width, "...", true));
  }

  invalidate(): void {}
}

/** Opens an optional note prompt after the user rejects a guarded modification. */
export async function promptGuardedMutationNote(
  ui: { custom<T>(...args: any[]): Promise<T> },
  reason: string,
): Promise<string | undefined> {
  const note = await ui.custom<string | null>(
    (_tui, theme, _keybindings, done) => new GuardedMutationNotePrompt(reason, theme, done),
    {
      overlay: true,
      overlayOptions: { anchor: "center", width: 72, maxHeight: 10 },
    },
  );

  return note?.trim() || undefined;
}

/** Builds the confirmation message required before guarded mutations. */
export function mutationGuardReason(
  cwd: string,
  absolutePath: string,
  configuredGuardedPaths: string[] = [],
): string | undefined {
  if (isOutsideProjectDirectory(cwd, absolutePath)) {
    return `modify file outside the project directory: ${absolutePath}`;
  }
  if (isInGuardedTestDirectory(cwd, absolutePath)) {
    return `modify guarded test file: ${relative(cwd, absolutePath)}`;
  }
  if (isProjectTestSettingsFile(cwd, absolutePath)) {
    return "modify guarded project test settings file: .pi/project-test-settings.ts";
  }

  const relativePath = projectRelativePath(cwd, absolutePath);
  if (configuredGuardedPaths.some((pattern) => matchesGuardedPathPattern(relativePath, pattern))) {
    return `modify configured guarded file: ${relativePath}`;
  }

  return undefined;
}
