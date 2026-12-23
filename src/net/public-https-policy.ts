import { isIP } from "node:net";

import { bareAddress, isPrivateOrLocalIp } from "./public-ip-ranges.js";

export { isPrivateOrLocalIp } from "./public-ip-ranges.js";

const BLOCKED_SUFFIXES = [
  ".localhost", ".local", ".internal", ".lan", ".home", ".corp", ".private", ".home.arpa",
];

export function isBlockedHostname(hostname: string): boolean {
  // A trailing dot only marks the name as fully qualified: `localhost.` is still localhost.
  const host = bareAddress(hostname).replace(/\.$/u, "").toLowerCase();
  if (host === "localhost" || host === "metadata.google.internal") return true;
  return BLOCKED_SUFFIXES.some((suffix) => host === suffix.slice(1) || host.endsWith(suffix));
}

/** Top-level names that never belong to a site on the public internet (RFC 2606, 6761, 9476). */
const NON_PUBLIC_TOP_LEVEL = new Set([
  "test", "example", "invalid", "localhost", "local", "onion", "alt", "arpa", "internal", "intranet",
  "lan", "home", "corp", "private",
]);

/** A name such as `jobs.example.com`: at least two labels under a top-level domain that can be public. */
export function isPublicDomainName(hostname: string): boolean {
  const labels = hostname.replace(/\.$/u, "").toLowerCase().split(".");
  const top = labels.at(-1) ?? "";
  return labels.length > 1 && labels.every((label) => /^[a-z0-9_](?:[a-z0-9_-]*[a-z0-9_])?$/u.test(label))
    && /^(?:[a-z]{2,63}|xn--[a-z0-9-]+)$/u.test(top)
    && !NON_PUBLIC_TOP_LEVEL.has(top) && !isBlockedHostname(hostname);
}

export function assertPublicHttpsUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error("只接受完整的 HTTPS 链接");
  }
  if (url.protocol !== "https:") throw new Error("这里读取的链接只允许 HTTPS。请在内置浏览器打开，或直接粘贴正文");
  if (url.username || url.password) throw new Error("链接不能包含用户名或密码");
  if (isBlockedHostname(url.hostname)) throw new Error("不能抓取内网或本机地址");
  if (isIP(bareAddress(url.hostname)) && isPrivateOrLocalIp(url.hostname)) {
    throw new Error("不能抓取内网或本机地址");
  }
  return url;
}
