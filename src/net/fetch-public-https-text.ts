import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";

import { decodeHtmlBytes } from "./html-charset.js";
import { firstTitleInnerHtml } from "./html-tag-scan.js";
import { htmlToVisibleText } from "./html-visible-text.js";
import { pinnedHttpsFetch } from "./pinned-https-fetch.js";
import { assertPublicHttpsUrl } from "./public-https-policy.js";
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
  deps?: { lookup?: PublicHttpsLookup; fetch?: PublicHttpsFetch },
): Promise<{ url: string; title: string; text: string }> {
  const lookup = deps?.lookup ?? defaultLookup;
  const fetchImpl = deps?.fetch ?? pinnedHttpsFetch;
  let current = assertPublicHttpsUrl(raw);
  for (let hop = 0; hop <= MAX_HOPS; hop += 1) {
    const addresses = await resolvePublicAddresses(current.hostname, lookup);
    const response = await fetchImpl(current.toString(), {
      method: "GET",
      redirect: "manual",
      credentials: "omit",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        Accept: "text/html, text/plain, application/xhtml+xml",
        "User-Agent": "Coolto-Desktop/1.0",
      },
    }, addresses);
    if (response.status >= 300 && response.status < 400) {
      const next = response.headers.get("location");
      if (!next || hop === MAX_HOPS) throw new Error("岗位链接重定向无效");
      current = assertPublicHttpsUrl(new URL(next, current).toString());
      continue;
    }
    const refusal = unreadableReason(response);
    if (refusal) {
      void response.body?.cancel().catch(() => undefined);
      throw new Error(refusal);
    }
    const type = response.headers.get("content-type");
    const body = decodeHtmlBytes(await readLimited(response), type);
    const text = htmlToVisibleText(body);
    if (text.length < 10) throw new Error("岗位页面没有足够的可读正文");
    return { url: current.toString(), title: titleOf(body, current), text };
  }
  throw new Error("岗位链接重定向过多");
}

function unreadableReason(response: Response): string | undefined {
  if (!response.ok) return "无法读取该岗位链接";
  const type = response.headers.get("content-type") ?? "text/html";
  if (!/text\/html|text\/plain|application\/xhtml\+xml/iu.test(type)) {
    return "该链接不是可读的岗位页面";
  }
  const length = Number(response.headers.get("content-length"));
  if (Number.isFinite(length) && length > PUBLIC_HTTPS_MAX_BYTES) return "岗位页面过大，无法抓取";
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
    throw new Error("无法解析该岗位链接");
  }
  if (records.some((row) => isFakeIpAnswer(row.address))) {
    throw new Error(
      "不能抓取内网或本机地址：当前代理软件（fake-IP 模式）把该网站解析到了保留地址，" +
      "无法确认它是公网网站。请在内置浏览器打开该岗位页，或直接粘贴岗位正文",
    );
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
      throw new Error("岗位页面过大，无法抓取");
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
