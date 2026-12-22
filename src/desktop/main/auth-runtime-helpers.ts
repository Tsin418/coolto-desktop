import type { CooltoApiClient } from "../../api/coolto-api-client.js";
import type { CurrentUser } from "../../api/types.js";
import type { SyncApi } from "../../api/sync-api.js";
import type { SyncRuntime } from "./sync/sync-runtime.js";
import type { ElectronAuthSessionStore } from "./electron-auth-session-store.js";

export async function startAuthSync(
  runtime: SyncRuntime,
  apiBaseUrl: string,
  user: CurrentUser,
  api: SyncApi,
  networkEnabled: boolean,
): Promise<void> {
  if (!user.deviceId) throw new Error("当前登录状态缺少设备标识，请重新登录");
  await runtime.start(apiBaseUrl, user.id, user.deviceId, api, networkEnabled);
}

export function saveAuthSession(
  store: ElectronAuthSessionStore,
  apiClient: CooltoApiClient,
  apiBaseUrl: string,
  user: CurrentUser,
): Promise<void> {
  return store.save({
    version: 1,
    apiBaseUrl,
    accessToken: apiClient.getSessionToken(),
    currentUser: user,
  });
}
