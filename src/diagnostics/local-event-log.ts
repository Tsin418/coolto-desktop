import { appendFile, mkdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

import { renameWithRetry } from "../desktop/main/atomic-rename.js";
import { sanitizeDiagnosticDetail } from "./sanitize.js";
import type {
  LocalDiagnosticAction,
  LocalDiagnosticEvent,
  LocalDiagnosticPhase,
} from "./types.js";

export type {
  LocalDiagnosticAction,
  LocalDiagnosticEvent,
  LocalDiagnosticPhase,
} from "./types.js";

const RING_MAX = 200;
/** events.jsonl rolls over to events.1.jsonl at this size, so the log stays near 2 MB. */
const LOG_MAX_BYTES = 1024 * 1024;
/** A rollover that failed (file held by a viewer or scanner) is retried after this delay. */
const ROLLOVER_RETRY_MS = 60_000;
const ring: LocalDiagnosticEvent[] = [];
let logDirectory: string | undefined;
let writeChain: Promise<void> = Promise.resolve();
let rolloverRetryAt = 0;

export function configureLocalDiagnostics(userDataPath: string): void {
  logDirectory = join(userDataPath, "diagnostics");
  rolloverRetryAt = 0;
}

export function localDiagnosticsLogPath(): string | undefined {
  return logDirectory ? join(logDirectory, "events.jsonl") : undefined;
}

/** Resolves once every event recorded so far has been appended to events.jsonl. */
export function flushLocalDiagnostics(): Promise<void> {
  return writeChain;
}

export function recentLocalDiagnostics(limit = 50): readonly LocalDiagnosticEvent[] {
  return ring.slice(Math.max(0, ring.length - limit));
}

export interface RecordLocalDiagnosticInput {
  action: LocalDiagnosticAction;
  phase: LocalDiagnosticPhase;
  detail?: Record<string, unknown>;
}

/** Append a metadata-only diagnostic event (memory ring + optional JSONL). */
export function recordLocalDiagnostic(input: RecordLocalDiagnosticInput): void {
  const detail = sanitizeDiagnosticDetail(input.detail);
  const event: LocalDiagnosticEvent = {
    schemaVersion: 1,
    id: randomUUID(),
    at: new Date().toISOString(),
    action: input.action,
    phase: input.phase,
    ...(detail ? { detail } : {}),
  };
  ring.push(event);
  if (ring.length > RING_MAX) ring.splice(0, ring.length - RING_MAX);
  const path = localDiagnosticsLogPath();
  if (!path || !logDirectory) return;
  const directory = logDirectory;
  writeChain = writeChain.then(async () => {
    await mkdir(directory, { recursive: true });
    await rollOverWhenFull(path, join(directory, "events.1.jsonl"));
    await appendFile(path, `${JSON.stringify(event)}\n`, "utf8");
  }).catch(() => undefined);
}

/** Keeps one previous file; while a rollover keeps failing, events still append. */
async function rollOverWhenFull(path: string, previous: string): Promise<void> {
  if (Date.now() < rolloverRetryAt) return;
  const size = await stat(path).then((info) => info.size, () => 0);
  if (size < LOG_MAX_BYTES) return;
  await renameWithRetry(path, previous).catch(() => {
    rolloverRetryAt = Date.now() + ROLLOVER_RETRY_MS;
  });
}
