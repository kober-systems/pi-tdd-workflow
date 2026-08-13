import { DEFAULT_MAX_BYTES, DEFAULT_MAX_LINES, createReadTool, formatSize, truncateHead } from "@earendil-works/pi-coding-agent";
import { readdir, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { Type } from "typebox";

export type ReadToolParams = {
  path: string;
  offset?: number;
  limit?: number;
};

type DirectoryEntry = {
  name: string;
  isDirectory: boolean;
};

type ReadToolResult = {
  content: Array<{ type: "text"; text: string }>;
  details?: unknown;
};

type ReadDelegate = {
  execute(
    toolCallId: string,
    params: ReadToolParams,
    signal?: AbortSignal,
    onUpdate?: unknown,
    ctx?: { cwd: string },
  ): Promise<ReadToolResult>;
};

type FileSystem = {
  stat(path: string): Promise<{ isDirectory(): boolean }>;
  readdir(path: string, options: { withFileTypes: true }): Promise<Array<{ name: string; isDirectory(): boolean }>>;
};

export const readSchema = Type.Object({
  path: Type.String({ description: "Path to the file to read (relative or absolute)" }),
  offset: Type.Optional(Type.Number({ description: "Line number to start reading from (1-indexed)" })),
  limit: Type.Optional(Type.Number({ description: "Maximum number of lines to read" })),
});

export function formatDirectoryReadOutput(path: string, entries: DirectoryEntry[]): string {
  const listing = entries.length === 0 ? "(empty)" : entries.map((entry) => `${entry.name}${entry.isDirectory ? "/" : ""}`).join("\n");
  return `# This is a directory, not a file: ${path}\n\n${listing}`;
}

function normalizeReadPath(path: string): string {
  return path.startsWith("@") ? path.slice(1) : path;
}

function toDirectoryEntry(entry: { name: string; isDirectory(): boolean }): DirectoryEntry {
  return {
    name: entry.name,
    isDirectory: entry.isDirectory(),
  };
}

function sortDirectoryEntries(entries: DirectoryEntry[]): DirectoryEntry[] {
  return [...entries].sort((left, right) => left.name.localeCompare(right.name));
}

export function createReadToolOverride(
  cwd?: string,
  dependencies: { readTool?: ReadDelegate; fs?: FileSystem } = {},
) {
  const fileSystem = dependencies.fs ?? { stat, readdir };

  return {
    name: "read",
    label: "read",
    description: "Read file contents or list directory contents.",
    promptSnippet: "Read files or directories; directory reads return an ls-style listing.",
    promptGuidelines: [
      "Use read to inspect files and directories instead of cat, sed, or ls.",
      "Use read when the target is a directory; it returns an ls-style listing with a note that the target is a directory, not a file.",
    ],
    parameters: readSchema,
    async execute(toolCallId: string, params: ReadToolParams, signal?: AbortSignal, onUpdate?: unknown, ctx?: { cwd: string }) {
      const requestedPath = normalizeReadPath(params.path);
      const baseCwd = ctx?.cwd ?? cwd ?? ".";
      const readTool = dependencies.readTool ?? createReadTool(baseCwd);
      const absolutePath = resolve(baseCwd, requestedPath);

      try {
        const pathStat = await fileSystem.stat(absolutePath);
        if (!pathStat.isDirectory()) {
          return readTool.execute(toolCallId, { ...params, path: requestedPath }, signal, onUpdate, ctx);
        }

        const entries = sortDirectoryEntries((await fileSystem.readdir(absolutePath, { withFileTypes: true })).map(toDirectoryEntry));
        const directoryOutput = formatDirectoryReadOutput(params.path, entries);
        const truncation = truncateHead(directoryOutput, { maxLines: DEFAULT_MAX_LINES, maxBytes: DEFAULT_MAX_BYTES });
        const output = truncation.truncated
          ? `${truncation.content}\n\n[Output truncated: ${truncation.outputLines} of ${truncation.totalLines} lines (${formatSize(truncation.outputBytes)} of ${formatSize(truncation.totalBytes)}).]`
          : truncation.content;

        return {
          content: [{ type: "text", text: output }],
          details: {
            path: absolutePath,
            isDirectory: true,
            entries,
          },
        };
      } catch {
        return readTool.execute(toolCallId, { ...params, path: requestedPath }, signal, onUpdate, ctx);
      }
    },
  };
}
