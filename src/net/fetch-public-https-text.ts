import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";

import { decodeHtmlBytes } from "./html-charset.js";
import { stripHtmlNoise } from "./html-strip-noise.js";
import { firstTitleInnerHtml } from "./html-tag-scan.js";
import { htmlToVisibleText } from "./html-visible-text.js";
import { pinnedHttpsFetch } from "./pinned-https-fetch.js";
import { assertPublicHttpsUrl, isPublicDomainName } from "./public-https-policy.js";
import { isFakeIpAnswer, isPrivateOrLocalIp } from "./public-ip-ranges.js";

/** How much of a page is parsed; the readers are only sure to be quick up to this size. */
export const PUBLIC_HTTPS_MAX_BYTES = 200_000;
/** How much is downloaded: most of a recruiting page is scripts, which are taken out unread. */
export const PUBLIC_HTTPS_MAX_DOWNLOAD_BYTES = 3_000_000;
export const PAGE_TOO_LARGE = "网页过大，这里读不了。请在内置浏览器打开，或直接粘贴正文";
const TIMEOUT_MS = 12_000;
const MAX_HOPS = 4;
/** Some sites send a visitor without their cookies round and round; a browser gets through. */
export const TOO_MANY_REDIRECTS = "链接重定向过多";

export interface PublicHttpsLookup {
  (hostname: string): Promise<Array<{ address: string }>>;
}

export interface PublicHttpsFetch {
  /** `addresses` are the ones just checked as public; connect to them, never re-resolve. */
  (url: string, init: RequestInit, addresses: readonly string[]): Promise<Response>;
}

export interface PublicHttpsDeps {
  lookup?: PublicHttpsLookup;
  fetch?: PublicHttpsFetch;
  signal?: AbortSignal | undefined;
}

export interface PublicHttpsPage {
  /** Where the redirects ended. */
  url: URL;
  body: string;
  kind: "html" | "text" | "json";
  /** Only the first part was read, because the page is larger than the limit. */
  cut: boolean;
}

export async function fetchPublicHttpsText(
  raw: string,
  deps?: PublicHttpsDeps,
): Promise<{ url: string; title: string; text: string }> {
  const { url, body, cut } = await fetchPublicHttpsPage(raw, deps);
  if (cut) throw new Error(PAGE_TOO_LARGE);
  const text = htmlToVisibleText(body);
  if (text.length < 10) throw new Error("网页没有足够的可读正文，可能需要登录或在浏览器中加载。请在内置浏览器打开，或直接粘贴正文");
  return { url: url.toString(), title: titleOf(body, url), text };
}

/** The page behind a public HTTPS address. Every hop is checked before it is connected to. */
export async function fetchPublicHttpsPage(
  raw: string, deps?: PublicHttpsDeps, maxBytes = PUBLIC_HTTPS_MAX_DOWNLOAD_BYTES,
): Promise<PublicHttpsPage> {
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
        Accept: "text/html, text/plain, application/xhtml+xml, application/json;q=0.5",
        "User-Agent": "Coolto-Desktop/1.0",
      },
    }, addresses).catch((error: unknown) => { throw connectionError(error, stop); });
    if (response.status >= 300 && response.status < 400) {
      const next = response.headers.get("location");
      if (hop === MAX_HOPS) throw new Error(TOO_MANY_REDIRECTS);
      if (!next) throw new Error("链接重定向无效");
      current = assertPublicHttpsUrl(new URL(next, current).toString());
      continue;
    }
    const refusal = unreadableReason(response);
    if (refusal) {
      void response.body?.cancel().catch(() => undefined);
      throw new Error(refusal);
    }
    const type = response.headers.get("content-type");
    const { bytes, cut } = await readLimited(response, maxBytes).catch((error: unknown) => { throw connectionError(error, stop); });
    const kind = /\bjson\b/iu.test(type ?? "") ? "json" : /text\/plain/iu.test(type ?? "") ? "text" : "html";
    return { url: current, kind, ...parsable(decodeHtmlBytes(bytes, type), kind, cut) };
  }
  throw new Error(TOO_MANY_REDIRECTS);
}

/** JSON is parsed by the engine itself, which is quick at any size that was let in. */
function parsable(text: string, kind: PublicHttpsPage["kind"], cut: boolean): { body: string; cut: boolean } {
  if (kind === "json" || text.length <= PUBLIC_HTTPS_MAX_BYTES) return { body: text, cut };
  const body = kind === "html" ? stripHtmlNoise(text) : text;
  return { body: body.slice(0, PUBLIC_HTTPS_MAX_BYTES), cut: cut || body.length > PUBLIC_HTTPS_MAX_BYTES };
}

/** What to say when the connection fails; stopping is not a failure and keeps its own error. */
function connectionError(error: unknown, stop: AbortSignal | undefined): unknown {
  if (stop?.aborted) return stop.reason;
  return new Error(error instanceof Error && error.name === "TimeoutError"
    ? "网页太久没有响应，请稍后再试，或直接粘贴正文"
    : "无法连接到这个网站，请检查网络和链接，或直接粘贴正文", { cause: error });
}

function unreadableReason(response: Response): string | undefined {
  const { status } = response;
  if (status === 404 || status === 410) return `这个页面不存在（状态码 ${status}），岗位可能已下线。请核对链接，或直接粘贴正文`;
  if ([401, 403, 407, 429, 451].includes(status)) {
    return `网站拒绝了读取（状态码 ${status}），可能需要登录或人机验证。请在内置浏览器打开，或直接粘贴正文`;
  }
  if (!response.ok) return `网站没有返回这个页面（状态码 ${status}），请稍后再试，或直接粘贴正文`;
  const type = response.headers.get("content-type") ?? "text/html";
  if (!/text\/html|text\/plain|application\/xhtml\+xml|application\/(?:[\w.+-]+\+)?json/iu.test(type)) {
    return "这个链接不是网页，可能是文件。请直接粘贴正文，或把文件添加到对话";
  }
  return undefined;
}

export async function resolvePublicAddresses(
  hostname: string,
  lookup: PublicHttpsLookup = defaultLookup,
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

/** Stops at the limit; what came before it may already hold what is needed. */
async function readLimited(response: Response, maxBytes: number): Promise<{ bytes: Uint8Array; cut: boolean }> {
  const reader = response.body?.getReader();
  if (!reader) return { bytes: new Uint8Array(await response.arrayBuffer()).subarray(0, maxBytes), cut: false };
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return { bytes: Buffer.concat(chunks), cut: false };
    if (!value) continue;
    total += value.byteLength;
    chunks.push(value);
    if (total > maxBytes) {
      void reader.cancel().catch(() => undefined);
      return { bytes: Buffer.concat(chunks).subarray(0, maxBytes), cut: true };
    }
  }
}

function titleOf(html: string, url: URL): string {
  const inner = firstTitleInnerHtml(html);
  const title = inner ? htmlToVisibleText(inner, 160) : "";
  return title || url.hostname;
}

async function defaultLookup(hostname: string): Promise<Array<{ address: string }>> {
  return dnsLookup(hostname, { all: true });
}
