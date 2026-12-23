import { translate } from "../i18n/locale.js";
import { announce } from "./announce.js";

/** A confirmed change closes its dialog, and only the eye sees that the list is different now. */
export function announceSaved(kind?: string): void {
  announce(translate(kind === "delete" ? "已删除" : "已保存"));
}
