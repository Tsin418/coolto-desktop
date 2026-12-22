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

export function assertPublicHttpsUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error("只接受完整的 HTTPS 岗位链接");
  }
  if (url.protocol !== "https:") throw new Error("岗位链接只允许 HTTPS");
  if (url.username || url.password) throw new Error("岗位链接不能包含用户名或密码");
  if (isBlockedHostname(url.hostname)) throw new Error("不能抓取内网或本机地址");
  if (isIP(bareAddress(url.hostname)) && isPrivateOrLocalIp(url.hostname)) {
    throw new Error("不能抓取内网或本机地址");
  }
  return url;
}
