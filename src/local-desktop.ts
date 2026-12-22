import type { CurrentUser, CurrentUserReader } from "./api/types.js";

export const LOCAL_DESKTOP_ORIGIN = "local://desktop";
export const LOCAL_DESKTOP_EMAIL = "local@desktop";
export const LOCAL_DESKTOP_TOKEN = "local-desktop-token";
export const DEFAULT_LLM_BASE_URL = "https://api.deepseek.com";
export const DEFAULT_LLM_MODEL_ID = "deepseek-flash";
export const OPENAI_LLM_BASE_URL = "https://api.openai.com/v1";

export function createLocalDesktopUser(
  userId: string,
  deviceId: string,
): CurrentUser {
  return {
    id: userId,
    email: LOCAL_DESKTOP_EMAIL,
    status: "active",
    deviceId,
  };
}

/**
 * Who the Agent and resume generation work for. This edition has no account server,
 * so the answer is the workspace on this computer and never a network request.
 */
export function localCurrentUserReader(user: CurrentUser): CurrentUserReader {
  return { getCurrentUser: async () => ({ ...user }) };
}
