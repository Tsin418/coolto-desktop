import { setTimeout as delay } from "node:timers/promises";

export class MailHttpError extends Error {
  public constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export interface MailFetchOptions {
  /** Cancels the request in flight and any Retry-After wait. */
  signal?: AbortSignal;
  /** Test seam; defaults to an abortable timer. */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

const REQUEST_TIMEOUT_MS = 30_000;
/** Gmail and Graph both answer throttling with 429, and overload with 503. */
const RETRYABLE_STATUS = new Set([429, 503]);
const MAX_RETRIES = 3;
/** A poll does not block longer than this per retry; a longer Retry-After fails the poll instead. */
const MAX_RETRY_WAIT_MS = 30_000;
const BASE_BACKOFF_MS = 1_000;

export async function fetchMailJson(
  url: string,
  accessToken: string,
  headers: Record<string, string> = {},
  options: MailFetchOptions = {},
): Promise<unknown> {
  const sleep = options.sleep ?? abortableSleep;
  for (let attempt = 0; ; attempt += 1) {
    options.signal?.throwIfAborted();
    const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}`, ...headers },
      signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout,
    });
    if (response.ok) return response.json() as Promise<unknown>;
    const body = (await response.text()).slice(0, 500);
    const error = new MailHttpError(response.status, `Mail API ${response.status}: ${body}`);
    const wait = attempt < MAX_RETRIES && RETRYABLE_STATUS.has(response.status)
      ? retryDelayMs(response.headers.get("retry-after"), attempt)
      : null;
    if (wait === null) throw error;
    await sleep(wait, options.signal);
  }
}

/**
 * Retry-After is either delay-seconds or an HTTP date. Without one, back off
 * exponentially. Returns null when the server asks for more than the cap.
 */
export function retryDelayMs(header: string | null, attempt: number, now = Date.now()): number | null {
  const value = header?.trim() ?? "";
  const requested = /^\d+$/u.test(value) ? Number(value) * 1_000
    : value ? Date.parse(value) - now : Number.NaN;
  if (!Number.isFinite(requested)) {
    return Math.min(BASE_BACKOFF_MS * 2 ** attempt, MAX_RETRY_WAIT_MS);
  }
  return requested > MAX_RETRY_WAIT_MS ? null : Math.max(0, requested);
}

async function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  try {
    await delay(ms, undefined, signal ? { signal } : {});
  } catch (error) {
    throw signal?.aborted ? signal.reason : error;
  }
}

export function record(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${label} 响应无效`);
  }
  return value as Record<string, unknown>;
}

export function string(value: unknown, label: string): string {
  if (typeof value !== "string" || !value) throw new Error(`${label} 缺失`);
  return value;
}
