import type { BrowserWindow, IpcMain } from "electron";

import { MAIL_SERVICES, type MailboxInput } from "../../../../inbox-signals/mailbox/mail-services.js";
import { scheduleChecks } from "../../job-search/check-schedule.js";
import { requiredId, strictRecord } from "../../tracker/tracker-ipc-validation.js";
import type { UserServicesResolver } from "../../user-services.js";
import { createMailboxWatch } from "./create-mailbox-watch.js";
import type { MailboxWatch } from "./mailbox-watch.js";

export const MAILBOX_IPC_CHANNELS = [
  "mailboxes:state", "mailboxes:connect", "mailboxes:cancel-connect", "mailboxes:check", "mailboxes:disconnect",
  "mailboxes:set-notify", "mailboxes:found", "mailboxes:text", "mailboxes:dismiss", "mailboxes:undo-notice",
] as const;

/** A mailbox is due every 20 minutes; looking for due ones more often catches up after a sleep. */
const LOOK_FOR_DUE_MS = 5 * 60_000;

/** `forgetSender`: drops whom a reply for this application would go to. */
export function registerMailboxIpc(
  ipcMain: IpcMain, window: BrowserWindow, services: Pick<UserServicesResolver, "get" | "isOpen">,
  forgetSender: (applicationId: string) => Promise<void> = async () => undefined,
): void {
  let made: { owner: object; watch: MailboxWatch } | undefined;
  const watch = async (): Promise<MailboxWatch> => {
    const owner = await services.get();
    if (made?.owner !== owner) {
      made?.watch.close();
      made = { owner, watch: createMailboxWatch(owner, window, {
        isOpen: () => services.isOpen(owner),
        send: (channel) => { if (!window.isDestroyed() && !window.webContents.isDestroyed()) window.webContents.send(channel); },
      }) };
    }
    return made.watch;
  };
  ipcMain.handle("mailboxes:state", async () => (await watch()).state());
  ipcMain.handle("mailboxes:connect", async (_event, value: unknown) => (await watch()).connect(mailboxInput(value)));
  ipcMain.handle("mailboxes:cancel-connect", async () => (await watch()).cancelConnect());
  ipcMain.handle("mailboxes:check", async (_event, id: unknown) => (await watch()).check(id === undefined ? undefined : requiredId(id, "id")));
  ipcMain.handle("mailboxes:disconnect", async (_event, id: unknown) => (await watch()).disconnect(requiredId(id, "id")));
  ipcMain.handle("mailboxes:set-notify", async (_event, notify: unknown) => {
    if (typeof notify !== "boolean") throw new Error("邮箱设置无效");
    return (await watch()).setNotify(notify);
  });
  ipcMain.handle("mailboxes:found", async () => (await watch()).found());
  ipcMain.handle("mailboxes:text", async (_event, id: unknown) => (await watch()).text(requiredId(id, "id")));
  ipcMain.handle("mailboxes:dismiss", async (_event, id: unknown) => (await watch()).dismiss(requiredId(id, "id")));
  // Of a pasted notice too: a mail about the same news may have left the list with its save.
  ipcMain.handle("mailboxes:undo-notice", async (_event, value: unknown, id: unknown) => {
    const undoId = requiredId(value, "undoId");
    const found = id === undefined || id === null ? undefined : requiredId(id, "id");
    const { notices } = await services.get();
    const result = await (await watch()).takeBack(found, () => notices.undo(undoId));
    // It is undone either way; the address is shown before anything is sent.
    if (result.status === "undone") await forgetSender(result.applicationId).catch(() => undefined);
    return result;
  });

  scheduleChecks(window, () => { void watch().then((current) => current.checkDue()).catch(() => undefined); }, LOOK_FOR_DUE_MS);
  window.once("closed", () => made?.watch.close());
}

export function mailboxInput(value: unknown): MailboxInput {
  const { service, address, code, host } = strictRecord(value, ["service", "address", "code", "host"], "邮箱");
  const known = MAIL_SERVICES.find((item) => item.id === service);
  if (!known || !isText(address) || !isText(code) || host !== undefined && !isText(host)) throw new Error("邮箱设置无效");
  return { service: known.id, address, code, ...host === undefined ? {} : { host } };
}

function isText(value: unknown): value is string {
  return typeof value === "string" && value.length <= 500;
}
