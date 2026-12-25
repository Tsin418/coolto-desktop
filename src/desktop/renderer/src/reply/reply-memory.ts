/** Who to answer for an application, as far as the last pasted message said. The host keeps it encrypted. */
import type { DesktopApi } from "@desktop/types";
import { replySource, type ReplySource } from "../../../../reply/reply-source.js";

/** Earlier versions kept addresses and subjects readable in this window's storage. */
const OLD_KEY = "coolto-reply-sources";
type Api = Pick<DesktopApi, "replySources">;
let moving: Promise<void> | undefined;

/** Removes the old copy only once the host has written it; a failure is tried again the next time. */
export function moveOldSources(api: Api): Promise<void> {
  moving ??= move(api).catch(() => { moving = undefined; });
  return moving;
}

async function move(api: Api): Promise<void> {
  const old = globalThis.localStorage?.getItem(OLD_KEY);
  if (old == null) return;
  let entries: unknown;
  try { entries = JSON.parse(old); } catch { entries = []; }
  await api.replySources.adopt(Array.isArray(entries) ? entries : []);
  globalThis.localStorage.removeItem(OLD_KEY);
}

export async function rememberSource(api: Api, applicationId: string, notice: string): Promise<void> {
  const source = replySource(notice);
  if (!source.to && !source.subject && !source.noReply) return;
  await moveOldSources(api);
  // Not being able to keep it costs one field to type later.
  await api.replySources.remember(applicationId, source).catch(() => undefined);
}

/** From the message at hand, else from the one saved earlier for this application. */
export async function sourceFor(api: Api, applicationId: string, notice: string | undefined): Promise<ReplySource> {
  const own = replySource(notice ?? "");
  if (own.to || own.subject || own.noReply) return own;
  await moveOldSources(api);
  return await api.replySources.get(applicationId).catch(() => undefined) ?? own;
}
