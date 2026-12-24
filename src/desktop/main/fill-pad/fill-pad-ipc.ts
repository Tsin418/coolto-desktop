import type { BrowserWindow, IpcMain, IpcMainInvokeEvent } from "electron";

import { isDateStyle } from "../../../fill-pad/date-styles.js";
import type { FillPadJobInput, FillPadPage } from "../../shared/types/fill-pad.js";
import { parseChoice } from "../apply/apply-ipc-validation.js";
import type { FillPadService } from "./fill-pad-service.js";
import type { FillPadWindow } from "./fill-pad-window.js";

/** Asked by the main window. */
export const FILL_PAD_MAIN_CHANNELS = ["fill-pad:open", "fill-pad:follow", "fill-pad:dismiss"] as const;
/** Asked by the fill window. */
export const FILL_PAD_WINDOW_CHANNELS = [
  "fill-pad:get", "fill-pad:copy", "fill-pad:reveal", "fill-pad:copy-resume", "fill-pad:record",
  "fill-pad:undo", "fill-pad:show-page", "fill-pad:close",
] as const;
export const FILL_PAD_IPC_CHANNELS = [...FILL_PAD_MAIN_CHANNELS, ...FILL_PAD_WINDOW_CHANNELS] as const;

const PAGES: readonly FillPadPage[] = ["profile", "experiences", "answers"];

export function registerFillPadIpc(
  ipc: IpcMain, main: BrowserWindow, pad: Pick<FillPadWindow, "open" | "close" | "isOpen" | "owns" | "changed">,
  service: FillPadService,
): void {
  const from = (allowed: (sender: unknown) => boolean) =>
    (channel: string, handler: (value: unknown) => unknown): void => {
      ipc.handle(channel, (event: IpcMainInvokeEvent, value: unknown) => {
        if (!allowed(event.sender) || event.senderFrame !== event.sender.mainFrame) throw new Error("请求无效");
        return handler(value);
      });
    };
  const fromMain = from((sender) => sender === main.webContents);
  const fromPad = from((sender) => pad.owns(sender));

  fromMain("fill-pad:open", (value) => {
    if (value !== undefined) service.setJob(parseJob(value));
    pad.open();
  });
  fromMain("fill-pad:follow", (value) => {
    const job = parseJob(value);
    if (!pad.isOpen) return;
    service.setJob(job);
    pad.changed();
  });
  fromMain("fill-pad:dismiss", () => pad.close());

  fromPad("fill-pad:get", () => service.view());
  fromPad("fill-pad:copy", (value) => {
    const { id, dateStyle } = object(value, ["id", "dateStyle"]);
    if (!isDateStyle(dateStyle)) throw new Error("请求无效");
    return service.copy(itemId(id), dateStyle);
  });
  fromPad("fill-pad:reveal", (value) => service.reveal(itemId(value)));
  fromPad("fill-pad:copy-resume", (value) => service.copyResume(itemId(value)));
  fromPad("fill-pad:record", (value) => {
    const { jdId, again, company } = object(value, ["jdId", "again", "company"]);
    if (typeof again !== "boolean" || (company !== undefined && (typeof company !== "string" || company.length > 300))) {
      throw new Error("请求无效");
    }
    return service.record({ jdId: itemId(jdId), again, ...(company === undefined ? {} : { company: company as string }) });
  });
  fromPad("fill-pad:undo", async () => {
    await service.undo();
    pad.changed();
  });
  fromPad("fill-pad:show-page", (value) => {
    if (!PAGES.includes(value as FillPadPage)) throw new Error("请求无效");
    if (main.isDestroyed()) return;
    if (main.isMinimized()) main.restore();
    main.show();
    main.focus();
    main.webContents.send("fill-pad:show-page", value);
  });
  fromPad("fill-pad:close", () => pad.close());
}

function parseJob(value: unknown): FillPadJobInput {
  const { jdId, way, resume, carried } = object(value, ["jdId", "way", "resume", "carried"]);
  const read = (choice: Record<string, unknown>) => parseChoice({ jdId, ...choice });
  const own = read({ way, resume });
  const before = carried === undefined ? undefined : read(object(carried, ["way", "resume"])).choice;
  return {
    jdId: own.jdId,
    ...(own.choice.way ? { way: own.choice.way } : {}), ...(own.choice.resume ? { resume: own.choice.resume } : {}),
    ...(before ? { carried: { ...(before.way ? { way: before.way } : {}), ...(before.resume ? { resume: before.resume } : {}) } } : {}),
  };
}

function itemId(value: unknown): string {
  if (typeof value !== "string" || !value || value.length > 200) throw new Error("请求无效");
  return value;
}

function object(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).some((key) => !keys.includes(key))) throw new Error("请求无效");
  return value as Record<string, unknown>;
}
