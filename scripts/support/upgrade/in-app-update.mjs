import { spawn } from "node:child_process";
import { join, resolve } from "node:path";

const STATE = "window.coolto.updates.getState()";

/** Serves a folder with latest*.yml on this computer, as COOLTO_UPDATE_FEED_URL names it. */
export async function startFeed(folder, port) {
  const script = resolve(import.meta.dirname, "..", "..", "update-feed-server.mjs");
  const server = spawn(process.execPath, [script, join(folder), String(port)], { stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((ready, fail) => {
    server.stdout.once("data", ready);
    server.once("exit", (code) => fail(new Error(`The update server ended with code ${code}`)));
  });
  server.stdout.resume();
  return { url: `http://127.0.0.1:${port}`, close: () => server.kill() };
}

/** Three clicks in the account menu: check, download, quit and install. Returns once the app has quit. */
export async function updateFromTheMenu(run, version) {
  const { app } = run;
  const reach = async (phase, timeoutMs) => {
    const state = await app.until(`the update to be ${phase}`,
      `${STATE}.then((state) => (state.phase === ${JSON.stringify(phase)} || state.phase === "error") && state)`, timeoutMs);
    if (state.phase === "error") throw new Error(`The update failed: ${JSON.stringify(state)}`);
    if (state.updateVersion !== version) throw new Error(`Offered version ${state.updateVersion} instead of ${version}`);
    await run.shot(`update-${phase}`);
  };
  await app.click(".user-menu-trigger");
  await app.click(".update-menu-row");
  await reach("available", 60_000);
  await app.click(".update-menu-row");
  await reach("downloaded", 240_000);
  const ended = app.ended(60_000);
  // Nobody may answer this click any more: the app quits.
  void app.click(".update-menu-row").catch(() => undefined);
  await ended;
}
