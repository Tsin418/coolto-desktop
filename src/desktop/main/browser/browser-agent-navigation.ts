import { addressActs } from "../../../browser/acting-address.js";

const ALLOWED_PROTOCOLS = new Set(["http:", "https:"]);

/** Agent navigation only accepts explicit HTTP(S) URLs. */
export function normalizeAgentNavigationUrl(input: string): string {
  const value = input.trim();
  if (!value) throw new Error("导航 URL 不能为空");
  if (value.length > 4096) throw new Error("导航 URL 过长");
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Agent 导航必须使用完整的 http:// 或 https:// URL");
  }
  if (!ALLOWED_PROTOCOLS.has(url.protocol)) {
    throw new Error("Agent 只能导航到 HTTP(S) 页面");
  }
  if (url.username || url.password) {
    throw new Error("Agent 导航 URL 不得包含用户名或密码");
  }
  if (addressActs(url)) {
    throw new Error("打开这个地址可能会直接提交、发送或撤回，Agent 不能打开；请告诉用户自己在浏览器里操作");
  }
  if (
    url.origin === "https://outlook.live.com" &&
    url.pathname === "/" && !url.search && !url.hash
  ) {
    url.pathname = "/mail/0/";
  }
  return url.toString();
}
