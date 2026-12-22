import type { IpcMain } from "electron";

import type { ConnectedInboxProvider } from "../../../inbox-signals/inbox-signal-types.js";
import { MAX_MAIL_FILE_BYTES, mailFileText } from "../../../inbox-signals/mail-file-text.js";
import { hostLanguage } from "../host-language.js";
import type { UserServices } from "../user-services.js";

export const MAIL_CONNECTION_IPC_CHANNELS = [
  "mail-connections:providers", "mail-connections:list",
  "mail-connections:connect", "mail-connections:disconnect",
  "mail-connections:cancel-connect", "mail-connections:save-client", "mail-connections:remove-client",
  "mail-connections:read-mail-file",
] as const;

export function registerMailConnectionIpc(
  ipcMain: IpcMain,
  services: () => Promise<UserServices>,
): void {
  ipcMain.handle("mail-connections:providers", async () =>
    (await services()).mailConnections.providers());
  ipcMain.handle("mail-connections:list", async () =>
    (await services()).mailConnections.list());
  ipcMain.handle("mail-connections:connect", async (_event, value: unknown) => {
    return (await services()).mailConnections.connect(provider(value));
  });
  ipcMain.handle("mail-connections:cancel-connect", async () =>
    (await services()).mailConnections.cancelConnect());
  ipcMain.handle("mail-connections:save-client", async (_event, value: unknown, input: unknown) => {
    const fields = input && typeof input === "object" ? input as Record<string, unknown> : {};
    const { clientId, clientSecret } = fields;
    if (typeof clientId !== "string" || clientSecret !== undefined && typeof clientSecret !== "string") {
      throw new Error("客户端 ID 无效");
    }
    return (await services()).mailConnections.saveClient(
      provider(value), { clientId, ...(clientSecret ? { clientSecret } : {}) },
    );
  });
  ipcMain.handle("mail-connections:remove-client", async (_event, value: unknown) =>
    (await services()).mailConnections.removeClient(provider(value)));
  ipcMain.handle("mail-connections:disconnect", async (_event, value: unknown) => {
    if (typeof value !== "string" || !value.trim()) throw new Error("connectionId 无效");
    return (await services()).mailConnections.disconnect(value.trim());
  });
  // Reads the bytes of a file the user picked; nothing is stored.
  ipcMain.handle("mail-connections:read-mail-file", (_event, value: unknown): string => {
    if (!(value instanceof Uint8Array)) throw new Error("邮件文件无法读取");
    if (value.byteLength > MAX_MAIL_FILE_BYTES) throw new Error("邮件文件超过 20MB，请复制正文后粘贴");
    return mailFileText(value, {
      language: hostLanguage() === "en-US" ? "en" : "zh",
      deviceZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
  });
}

function provider(value: unknown): ConnectedInboxProvider {
  if (value !== "gmail" && value !== "outlook") throw new Error("邮箱 Provider 无效");
  return value;
}
