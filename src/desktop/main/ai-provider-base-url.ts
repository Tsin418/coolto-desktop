/** A saved key belongs to the server it was entered for, so it must not follow an address elsewhere. */
export { isSameServer as isSameAiProviderServer } from "../../agent/provider-address.js";

/** Far above any real gateway path; keeps a pasted blob out of the stored config. */
export const AI_PROVIDER_BASE_URL_MAX_LENGTH = 2_048;

const INVALID_BASE_URL = "接口地址无效，请填写以 http:// 或 https:// 开头的完整地址";
const BASE_URL_WITH_CREDENTIALS = "接口地址不能包含用户名或密码";

/**
 * The stored API key is sent to this address as a Bearer token, and the address is shown
 * back in Settings, so it must be an http(s) URL with no user name or password in it.
 * Whether plain http to a remote host is allowed is a separate product decision.
 * An empty value keeps its existing meaning: use the default address.
 */
export function assertAiProviderBaseUrl(value: string): void {
  const trimmed = value.trim();
  if (!trimmed) return;
  if (trimmed.length > AI_PROVIDER_BASE_URL_MAX_LENGTH) throw new Error(INVALID_BASE_URL);
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error(INVALID_BASE_URL);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error(INVALID_BASE_URL);
  if (url.username || url.password) throw new Error(BASE_URL_WITH_CREDENTIALS);
}
