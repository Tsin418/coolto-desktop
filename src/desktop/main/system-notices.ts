import { Notification, type BrowserWindow } from "electron";

import type { ReminderNotificationPort, ReminderWindowPort } from "./tracker/reminder-scheduler-core.js";

/** Electron drops the click of a collected notification, so shown ones stay referenced; bounded. */
const MAX_RETAINED = 20;

export interface SystemNotice { title: string; body: string }
export type ShowSystemNotice = (notice: SystemNotice, open: () => void) => void;

/** Shows a notification of the system; a click brings the window up and runs `open`. */
export function systemNotices(
  window: ReminderWindowPort,
  create: (notice: SystemNotice) => ReminderNotificationPort | undefined,
): ShowSystemNotice {
  const retained = new Set<ReminderNotificationPort>();
  return (notice, open) => {
    const notification = create(notice);
    if (!notification) return;
    retained.add(notification);
    for (const oldest of retained) {
      if (retained.size <= MAX_RETAINED) break;
      retained.delete(oldest);
    }
    notification.once("click", () => {
      retained.delete(notification);
      if (window.isDestroyed?.()) return;
      if (window.isMinimized()) window.restore();
      window.show();
      window.focus();
      open();
    });
    notification.show();
  };
}

export function electronSystemNotices(window: BrowserWindow): ShowSystemNotice {
  return systemNotices(window, (notice) =>
    Notification.isSupported() ? new Notification({ ...notice, silent: false }) : undefined);
}
