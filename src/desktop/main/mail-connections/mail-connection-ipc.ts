import { parseOffer } from "../../../tracker/offer.js";
import type { IpcMain } from "electron";

import type { ConnectedInboxProvider } from "../../../inbox-signals/inbox-signal-types.js";
import { MAX_MAIL_FILE_BYTES, mailFileText } from "../../../inbox-signals/mail-file-text.js";
import { hostLanguage } from "../host-language.js";
import { requiredId, strictRecord } from "../tracker/tracker-ipc-validation.js";
import type { UserServices } from "../user-services.js";
import type { NoticeCheckRequest } from "../../shared/types/notices.js";

export const MAIL_CONNECTION_IPC_CHANNELS = [
  "mail-connections:providers", "mail-connections:list",
  "mail-connections:connect", "mail-connections:disconnect",
  "mail-connections:cancel-connect", "mail-connections:save-client", "mail-connections:remove-client",
  "mail-connections:read-mail-file", "mail-connections:check-notice", "mail-connections:save-notice",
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
  ipcMain.handle("mail-connections:check-notice", async (_event, value: unknown) =>
    (await services()).notices.check(noticeRequest(value)));
  ipcMain.handle("mail-connections:save-notice", async (_event, value: unknown, offer: unknown) =>
    (await services()).notices.save(requiredId(value, "updateId"),
      offer === undefined || offer === null ? undefined : parseOffer(offer)));
}

const MAX_NOTICE_LENGTH = 200_000;

function noticeRequest(value: unknown): NoticeCheckRequest {
  const { text, target, round, cancel, manual } = strictRecord(value, ["text", "target", "round", "cancel", "manual"], "通知");
  if (typeof text !== "string" || text.length > MAX_NOTICE_LENGTH) throw new Error("通知内容无效");
  const picked = {
    ...round === undefined ? {} : { round: requiredId(round, "round") },
    ...cancel === undefined ? {} : { cancel: requiredId(cancel, "cancel") },
    ...manual === undefined ? {} : { manual: typedTime(manual) },
  };
  if (target === undefined) return { text, ...picked };
  const fields = strictRecord(target, ["applicationId", "companyName", "roleName"], "投递");
  if (fields.applicationId !== undefined) {
    return { text, ...picked, target: { applicationId: requiredId(fields.applicationId, "applicationId") } };
  }
  return { text, ...picked, target: { companyName: shortText(fields.companyName), roleName: shortText(fields.roleName) } };
}

function typedTime(value: unknown): NonNullable<NoticeCheckRequest["manual"]> {
  const { as, at } = strictRecord(value, ["as", "at"], "时间");
  if (as !== "interview" && as !== "test" && as !== "due" && as !== "booking") throw new Error("时间类型无效");
  const real = typeof at === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/u.test(at) &&
    new Date(`${at}Z`).toJSON()?.startsWith(at);
  if (at !== "" && !real) throw new Error("时间无效");
  return { as, at: at as string };
}

function shortText(value: unknown): string {
  if (typeof value !== "string" || value.length > 200) throw new Error("公司或岗位名称无效");
  return value;
}

function provider(value: unknown): ConnectedInboxProvider {
  if (value !== "gmail" && value !== "outlook") throw new Error("邮箱 Provider 无效");
  return value;
}
