export interface StoredShellPrefs {
  alwaysOnTop: boolean;
  /** Missing until the user has answered what the X should do. */
  closeToTray?: boolean;
  /** System notifications say a time and that something is planned, nothing else. */
  hideNoticeNames?: true;
}

export function parseDesktopShellPrefs(raw: unknown): StoredShellPrefs {
  if (!raw || typeof raw !== "object") return { alwaysOnTop: false };
  const { alwaysOnTop, closeToTray, hideNoticeNames } = raw as {
    alwaysOnTop?: unknown; closeToTray?: unknown; hideNoticeNames?: unknown;
  };
  return {
    alwaysOnTop: alwaysOnTop === true,
    ...(typeof closeToTray === "boolean" ? { closeToTray } : {}),
    ...(hideNoticeNames === true ? { hideNoticeNames } : {}),
  };
}
