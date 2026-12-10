import { homedir, tmpdir } from "node:os";
import { types } from "node:util";

import type { IpcMain, IpcMainInvokeEvent } from "electron";

/**
 * The renderer must never receive absolute paths. Electron forwards a failing
 * `ipcMain.handle` listener as `error.toString()`, and Node fs errors embed the
 * full path (`EBUSY: …, open 'C:\Users\…\resume.pdf'`), so IPC rejections and
 * pushed error text are reduced to file names here before leaving main. Text
 * without an absolute path is returned unchanged, so localized messages and
 * code prefixes (`EBUSY:`) the renderer matches on keep working.
 */

/** Directory segments (spaces allowed, never ending in one) and the final segment. */
const DIR = String.raw`(?:(?:[^\\/\r\n'"\x60<>|:*?]*[^\s\\/'"\x60<>|:*?])?[\\/])*`;
const LAST = String.raw`[^\s\\/'"\x60<>|:*?,;)\]}]*`;
/** `C:\`, `C:/`, `\\?\C:\` (not a URL scheme such as `https:/`). */
const WINDOWS_ROOT = String.raw`(?:\\\\[?.]\\)?(?<![\w])[A-Za-z]:[\\/]`;
/** `\\server\share`, `\\?\UNC\server`, `\\.\pipe`. */
const UNC_ROOT = String.raw`(?<=^|[\s'"\x60(\[=,;:])\\\\(?:[?.]\\(?:UNC\\)?)?(?=[^\\\s])`;
/** POSIX paths are scrubbed only under user/temp/volume roots so URL paths stay intact. */
const POSIX_ROOTS = [
  "/Users/", "/home/", "/root/", "/tmp/", "/private/", "/var/folders/", "/var/tmp/",
  "/Volumes/", "/media/", "/mnt/", "/run/media/", "/run/user/",
];
const ABSOLUTE_PATH = new RegExp(
  `(?:${WINDOWS_ROOT}|${UNC_ROOT}|${posixRootPattern()})${DIR}${LAST}`,
  "gu",
);
const SYSTEM_PATH_KEYS = ["path", "dest"] as const;
const KEPT_KEYS = ["code", "errno", "syscall"] as const;

type InvokeListener = (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown;
type ErrorFields = Error & Record<string, unknown>;

/** Replaces `knownPaths` and any remaining absolute path in `text` with its last segment. */
export function sanitizeRendererText(text: string, knownPaths: readonly string[] = []): string {
  let result = text;
  for (const path of knownPathVariants(knownPaths)) {
    const name = lastSegment(path);
    if (name !== path) result = result.split(path).join(name);
  }
  return result.replace(ABSOLUTE_PATH, (match) => lastSegment(match));
}

/**
 * Renderer-safe form of a thrown value. An error whose message holds a path is
 * replaced by a new Error with the same name, `code`, `errno` and `syscall`
 * (never `path` / `dest`); anything else is returned as-is.
 */
export function rendererSafeError(error: unknown): unknown {
  if (typeof error === "string") return sanitizeRendererText(error);
  if (!(error instanceof Error) && !types.isNativeError(error)) return error;
  const fields = error as ErrorFields;
  if (typeof fields.message !== "string") return error;
  const known = SYSTEM_PATH_KEYS.map((key) => fields[key])
    .filter((value): value is string => typeof value === "string");
  const message = sanitizeRendererText(fields.message, known);
  if (message === fields.message) return error;
  const safe = new Error(message) as ErrorFields;
  safe.name = fields.name;
  for (const key of KEPT_KEYS) {
    if (fields[key] !== undefined) safe[key] = fields[key];
  }
  safe.stack = typeof fields.stack === "string"
    ? sanitizeRendererText(fields.stack, known)
    : `${safe.name}: ${message}`;
  return safe;
}

/** `error.message` (or `String(error)`) with absolute paths reduced to file names. */
export function rendererSafeErrorMessage(error: unknown): string {
  const safe = rendererSafeError(error);
  return safe instanceof Error ? safe.message : String(safe);
}

/** Copy of a pushed event whose string `error` / `message` fields hold no absolute path. */
export function rendererSafeEventText<T extends object>(event: T): T {
  const fields = event as unknown as Record<string, unknown>;
  let copy: Record<string, unknown> | undefined;
  for (const key of ["error", "message"]) {
    const value = fields[key];
    if (typeof value !== "string") continue;
    const safe = sanitizeRendererText(value);
    if (safe !== value) (copy ??= { ...fields })[key] = safe;
  }
  return (copy ?? event) as T;
}

/**
 * View of `ipcMain` whose `handle` / `handleOnce` listeners rethrow
 * renderer-safe errors. Every other member is the original, bound to it.
 */
export function rendererSafeIpcMain(ipcMain: IpcMain): IpcMain {
  return new Proxy(ipcMain, {
    get(target, property) {
      if (property === "handle" || property === "handleOnce") {
        return (channel: string, listener: InvokeListener) =>
          target[property](channel, rendererSafeListener(listener));
      }
      const value: unknown = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

function rendererSafeListener(listener: InvokeListener): InvokeListener {
  return async (event, ...args) => {
    try {
      return await listener(event, ...args);
    } catch (error: unknown) {
      throw rendererSafeError(error);
    }
  };
}

function lastSegment(path: string): string {
  return path.split(/[\\/]/u).filter((part) => part.length > 0).at(-1) ?? "";
}

/** The path itself plus its macOS `/private` realpath twin, longest first. */
function knownPathVariants(paths: readonly string[]): string[] {
  const variants = new Set<string>();
  for (const path of paths) {
    if (path.length < 2) continue;
    variants.add(path);
    if (/^\/(?:var|tmp|etc)\//u.test(path)) variants.add(`/private${path}`);
    if (path.startsWith("/private/")) variants.add(path.slice("/private".length));
  }
  return [...variants].sort((left, right) => right.length - left.length);
}

function posixRootPattern(): string {
  const dynamic = [homedir(), tmpdir()]
    .filter((root) => /^\/[^/]+\/[^/]+/u.test(root))
    .map((root) => `${root.replace(/\/+$/u, "")}/`);
  const roots = [...new Set([...POSIX_ROOTS, ...dynamic])]
    .map((root) => root.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"));
  return String.raw`(?<![\w.~%-])(?:${roots.join("|")})`;
}
