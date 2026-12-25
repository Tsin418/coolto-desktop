import { constants, setPriority } from "node:os";

import type { App, Session } from "electron";

/**
 * After `quit` Chromium still ends its processes one after another, and waits up to ten seconds
 * for the network process. What each process does last often runs in a background thread of the
 * lowest priority. While other programs keep all processors busy, Windows gives such a thread
 * no time for five seconds and more: the window was gone, but Coolto stayed for 10 to 40 seconds
 * and held the files that an update replaces.
 */
const NETWORK_PROCESS = "network.mojom.NetworkService";

interface System {
  platform: NodeJS.Platform;
  pid: number;
  setPriority(pid: number, priority: number): void;
  kill(pid: number): void;
}

const thisSystem: System = {
  platform: process.platform,
  pid: process.pid,
  setPriority,
  kill: (pid) => { process.kill(pid); },
};

/** Only those that are kept on disk; the cookies of the others end with the app. */
const sessions = new Set<Pick<Session, "cookies">>();
let changes = 0;
let saved = false;
/** A page can still set a cookie while its window closes. */
const noteChange = (): void => { changes += 1; saved = false; };

/** Call it before `ready`, so that no session is missed. */
export function watchSessions(app: Pick<App, "on">): void {
  app.on("session-created", (session) => { if (session.isPersistent()) sessions.add(session); });
}

/** Cookies are the only data of the user that the network process holds; it writes them every 30 seconds. */
export async function saveCookies(): Promise<void> {
  saved = false;
  const before = changes;
  const stores = [...sessions].map((session) => session.cookies);
  for (const store of stores) {
    store.removeListener("changed", noteChange);
    store.on("changed", noteChange);
  }
  await Promise.all(stores.map((store) => store.flushStore()));
  saved = changes === before;
}

type EndingApp = Pick<App, "on" | "getAppMetrics" | "commandLine">;
let quit = false;

/** True once the app has quit; nothing new may start then. */
export function hasQuit(): boolean {
  return quit;
}

/**
 * Lets the processes end soon on a busy computer. This is no forced exit: the main process still
 * writes and closes everything itself. Only the network process is ended, and only when it has
 * nothing left to write; otherwise Chromium waits for it as before.
 */
export function endSoonAfterQuit(app: EndingApp, opensPages: boolean, system: System = thisSystem): void {
  app.on("quit", () => {
    quit = true;
    if (system.platform !== "win32") return;
    attempt(() => system.setPriority(system.pid, constants.priority.PRIORITY_HIGH));
    for (const { pid, serviceName } of app.getAppMetrics()) {
      if (pid === system.pid) continue;
      // A new class moves all threads by the same step, but none below 1. So down and up again
      // brings the background threads above those of ordinary programs, too.
      attempt(() => system.setPriority(pid, constants.priority.PRIORITY_LOW));
      attempt(() => system.setPriority(pid, constants.priority.PRIORITY_HIGH));
      if (serviceName !== NETWORK_PROCESS || (opensPages && !saved)) continue;
      // Chromium often starts a new network process for its last moments, which would empty the log.
      app.commandLine.removeSwitch("log-net-log");
      attempt(() => system.kill(pid));
    }
  });
}

/** A process that has just ended by itself is no error here. */
function attempt(action: () => void): void {
  try {
    action();
  } catch {
    // Then it ends as it did before.
  }
}
