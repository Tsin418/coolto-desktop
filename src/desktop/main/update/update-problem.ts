import { rendererSafeError } from "../ipc-error-sanitizer.js";
import type { UpdateStateEvent } from "../../shared/types.js";
import type { UpdateFileInfo } from "./update-downloader.js";
import { selectZipFile } from "./update-downloader.js";

/** Connection failures as Chromium (electron-updater, net.fetch) and Node report them. */
const NO_CONNECTION =
  /net::ERR_|\b(?:ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENETUNREACH|EHOSTUNREACH)\b|request timed out|fetch failed/iu;
/** GitHub limits the requests of one address, which a whole office or campus may share. */
const REFUSED = /\bHttpError: (?:403|429)\b|HTTP_ERROR_(?:403|429)\b|HTTP (?:403|429)\b/u;
const BAD_CHECKSUM = /ERR_CHECKSUM_MISMATCH|SHA-512 不匹配/u;
const RELEASE_TAG = /\/releases\/download\/([^/\s]+)\//u;

type ErrorEvent = Extract<UpdateStateEvent, { type: "error" }>;

/**
 * Turns a failed check into what the user should hear. GitHub answers a release that
 * has no latest*.yml with an error, also when that release is the installed version.
 */
export function checkFailureEvent(
  error: unknown,
  currentVersion: string,
): ErrorEvent | { type: "not-available" } {
  const code = errorCode(error);
  if (code === "ERR_UPDATER_CHANNEL_FILE_NOT_FOUND") {
    const version = releaseVersion(error);
    if (version && !isNewerVersion(version, currentVersion)) return { type: "not-available" };
    return noInstallerEvent(version);
  }
  // Packages that are not made by a release workflow carry no update address.
  if (code === "ENOENT" && /app-update\.yml/u.test(errorText(error))) return unsupportedEvent();
  return failureEvent(error, "check");
}

export function failureEvent(error: unknown, stage: ErrorEvent["stage"]): ErrorEvent {
  const text = errorText(error);
  const problem = BAD_CHECKSUM.test(text) ? "checksum" as const
    : REFUSED.test(text) ? "refused" as const
    : NO_CONNECTION.test(text) ? "offline" as const : undefined;
  return { type: "error", stage, message: updateErrorMessage(error), ...(problem ? { problem } : {}) };
}

export function noInstallerEvent(version: string | undefined): ErrorEvent {
  return {
    type: "error", stage: "check", problem: "no-installer",
    message: "新版本没有适合本机系统的安装包。",
    ...(version ? { version } : {}),
  };
}

export function unsupportedEvent(): ErrorEvent {
  return {
    type: "error", stage: "check", problem: "unsupported",
    message: "这个构建不能自动更新。",
  };
}

export function hasInstallerFor(
  platform: NodeJS.Platform,
  files: readonly UpdateFileInfo[] | undefined,
): boolean {
  if (!files?.length) return false;
  if (platform === "win32") return files.some((file) => /\.exe$/iu.test(file.url));
  if (platform !== "darwin") return false;
  try {
    return Boolean(selectZipFile(files));
  } catch {
    return false;
  }
}

/** Compares the numbers of two release versions; anything unreadable is not newer. */
export function isNewerVersion(candidate: string, current: string): boolean {
  const [next, now] = [versionNumbers(candidate), versionNumbers(current)];
  if (!next || !now) return false;
  const index = next.findIndex((value, position) => value !== now[position]);
  return index >= 0 && next[index]! > now[index]!;
}

export function updateErrorMessage(error: unknown): string {
  const safe = rendererSafeError(error);
  return safe instanceof Error ? safe.message || safe.name : String(safe);
}

function releaseVersion(error: unknown): string | undefined {
  const tag = RELEASE_TAG.exec(errorText(error))?.[1];
  return tag && versionNumbers(tag) ? tag.replace(/^v/u, "") : undefined;
}

function versionNumbers(value: string): number[] | undefined {
  const match = /^v?(\d+)\.(\d+)\.(\d+)/u.exec(value.trim());
  return match ? match.slice(1).map(Number) : undefined;
}

function errorCode(error: unknown): string {
  return String((error as { code?: unknown } | null)?.code ?? "");
}

function errorText(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const cause = error.cause instanceof Error ? ` ${errorCode(error.cause)} ${error.cause.message}` : "";
  return `${errorCode(error)} ${error.message}${cause}`;
}
