import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";

import { decodeHtmlBytes } from "./html-charset.js";
import { firstTitleInnerHtml } from "./html-tag-scan.js";
import { htmlToVisibleText } from "./html-visible-text.js";
import { pinnedHttpsFetch } from "./pinned-https-fetch.js";
import { assertPublicHttpsUrl, isPublicDomainName } from "./public-https-policy.js";
import { isFakeIpAnswer, isPrivateOrLocalIp } from "./public-ip-ranges.js";

export const PUBLIC_HTTPS_MAX_BYTES = 200_000;
const TIMEOUT_MS = 12_000;
const MAX_HOPS = 4;

export interface PublicHttpsLookup {
  (hostname: string): Promise<Array<{ address: string }>>;
}

export interface PublicHttpsFetch {
  /** `addresses` are the ones just checked as public; connect to them, never re-resolve. */
  (url: string, init: RequestInit, addresses: readonly string[]): Promise<Response>;
}

export async function fetchPublicHttpsText(
  raw: string,
  deps?: { lookup?: PublicHttpsLookup; fetch?: PublicHttpsFetch; signal?: AbortSignal | undefined },
): Promise<{ url: string; title: string; text: string }> {
  const lookup = deps?.lookup ?? defaultLookup;
  const fetchImpl = deps?.fetch ?? pinnedHttpsFetch;
  const stop = deps?.signal;
  let current = assertPublicHttpsUrl(raw);
  for (let hop = 0; hop <= MAX_HOPS; hop += 1) {
    stop?.throwIfAborted();
    const addresses = await resolvePublicAddresses(current.hostname, lookup);
    stop?.throwIfAborted();
    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    const response = await fetchImpl(current.toString(), {
      method: "GET",
      redirect: "manual",
      credentials: "omit",
      signal: stop ? AbortSignal.any([stop, timeout]) : timeout,
      headers: {
        Accept: "text/html, text/plain, application/xhtml+xml",
        "User-Agent": "Coolto-Desktop/1.0",
      },
    }, addresses).catch((error: unknown) => { throw connectionError(error, stop); });
    if (response.status >= 300 && response.status < 400) {
      const next = response.headers.get("location");
      if (!next || hop === MAX_HOPS) throw new Error("链接重定向无效");
      current = assertPublicHttpsUrl(new URL(next, current).toString());
      continue;
    }
    const refusal = unreadableReason(response);
    if (refusal) {
      void response.body?.cancel().catch(() => undefined);
      throw new Error(refusal);
    }
    const type = response.headers.get("content-type");
    const bytes = await readLimited(response).catch((error: unknown) => {
      throw error instanceof PageTooLargeError ? error : connectionError(error, stop);
    });
    const body = decodeHtmlBytes(bytes, type);
    const text = htmlToVisibleText(body);
    if (text.length < 10) throw new Error("网页没有足够的可读正文，可能需要登录或在浏览器中加载。请在内置浏览器打开，或直接粘贴正文");
    return { url: current.toString(), title: titleOf(body, current), text };
  }
  throw new Error("链接重定向过多");
}

class PageTooLargeError extends Error {
  public constructor() { super("网页过大，无法抓取"); }
}

/** What to say when the connection fails; stopping is not a failure and keeps its own error. */
function connectionError(error: unknown, stop: AbortSignal | undefined): unknown {
  if (stop?.aborted) return stop.reason;
  return new Error(error instanceof Error && error.name === "TimeoutError"
    ? "网页太久没有响应，请稍后再试，或直接粘贴正文"
    : "无法连接到这个网站，请检查网络和链接，或直接粘贴正文", { cause: error });
}

function unreadableReason(response: Response): string | undefined {
  if (!response.ok) return `网站没有返回这个页面（状态码 ${response.status}）`;
  const type = response.headers.get("content-type") ?? "text/html";
  if (!/text\/html|text\/plain|application\/xhtml\+xml/iu.test(type)) {
    return "该链接不是可读的网页";
  }
  const length = Number(response.headers.get("content-length"));
  if (Number.isFinite(length) && length > PUBLIC_HTTPS_MAX_BYTES) return new PageTooLargeError().message;
  return undefined;
}

async function resolvePublicAddresses(
  hostname: string,
  lookup: PublicHttpsLookup,
): Promise<string[]> {
  const host = hostname.replace(/^\[|\]$/g, "");
  if (isIP(host)) {
    if (isPrivateOrLocalIp(host)) throw new Error("不能抓取内网或本机地址");
    return [host];
  }
  let records: Array<{ address: string }>;
  try {
    records = await lookup(host);
  } catch {
    throw new Error("找不到这个网站，请检查链接和网络");
  }
  // A proxy in fake-IP mode answers with a stand-in address and resolves the name itself, so the
  // real address cannot be checked here. The connection still needs a certificate for this public
  // name, which a device on the user's network does not have.
  if (records.length && isPublicDomainName(host) && records.every((row) => isFakeIpAnswer(row.address))) {
    return records.map((row) => row.address);
  }
  if (!records.length || records.some((row) => isPrivateOrLocalIp(row.address))) {
    throw new Error("不能抓取内网或本机地址");
  }
  return records.map((row) => row.address);
}

async function readLimited(response: Response): Promise<Uint8Array> {
  const reader = response.body?.getReader();
  if (!reader) {
    return new Uint8Array(await response.arrayBuffer()).subarray(0, PUBLIC_HTTPS_MAX_BYTES);
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > PUBLIC_HTTPS_MAX_BYTES) {
      void reader.cancel().catch(() => undefined);
      throw new PageTooLargeError();
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

function titleOf(html: string, url: URL): string {
  const inner = firstTitleInnerHtml(html);
  const title = inner ? htmlToVisibleText(inner, 160) : "";
  return title || url.hostname;
}

async function defaultLookup(hostname: string): Promise<Array<{ address: string }>> {
  return dnsLookup(hostname, { all: true });
}
