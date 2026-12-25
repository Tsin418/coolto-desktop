/**
 * Starting Coolto with the computer, so that reminders arrive without opening it. It is a setting of
 * the whole user account: only the installed app reads or writes it, never a development build, the
 * local package or a check that runs in a temporary profile.
 */
import { ownsCooltoLinks } from "./app-identity.js";

/** Windows is told to pass this, so that such a start stays in the tray. */
export const BACKGROUND_SWITCH = "--background";

type LoginApp = Pick<Electron.App,
  "isPackaged" | "getName" | "commandLine" | "getLoginItemSettings" | "setLoginItemSettings">;

const supported = (app: LoginApp, platform: string): boolean =>
  (platform === "win32" || platform === "darwin") && ownsCooltoLinks(app);

export function loginItem(app: LoginApp, platform: string = process.platform) {
  // Windows finds the entry again only when asked with the same arguments.
  const options = platform === "win32" ? { args: [BACKGROUND_SWITCH] } : {};
  return {
    /** Undefined where it is not offered. */
    enabled(): boolean | undefined {
      if (!supported(app, platform)) return undefined;
      const settings = app.getLoginItemSettings(options);
      // The task manager of Windows can switch an entry off and leave it there.
      return settings.openAtLogin && (platform !== "win32" || settings.executableWillLaunchAtLogin !== false);
    },
    set(on: boolean): void {
      if (supported(app, platform)) app.setLoginItemSettings({ openAtLogin: on, ...options });
    },
  };
}

export function startedInBackground(app: LoginApp, platform: string, argv: readonly string[]): boolean {
  if (!supported(app, platform)) return false;
  return platform === "darwin" ? app.getLoginItemSettings().wasOpenedAtLogin : argv.includes(BACKGROUND_SWITCH);
}
