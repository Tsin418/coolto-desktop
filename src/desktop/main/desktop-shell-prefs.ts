export interface StoredShellPrefs {
  alwaysOnTop: boolean;
  /** Missing until the user has answered what the X should do. */
  closeToTray?: boolean;
}

export function parseDesktopShellPrefs(raw: unknown): StoredShellPrefs {
  if (!raw || typeof raw !== "object") return { alwaysOnTop: false };
  const { alwaysOnTop, closeToTray } = raw as { alwaysOnTop?: unknown; closeToTray?: unknown };
  return {
    alwaysOnTop: alwaysOnTop === true,
    ...(typeof closeToTray === "boolean" ? { closeToTray } : {}),
  };
}
