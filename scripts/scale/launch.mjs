// Starts the local build on a profile and gives the caller the page (CDP) and the main process (inspector).
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { connectCdp, evaluate, isCooltoPageUrl } from "../support/coolto-desktop-cdp.mjs";
import { freePort } from "../support/packaged-app.mjs";
import { pageActions } from "../support/packaged-page.mjs";

export const repo = resolve(import.meta.dirname, "..", "..");
const require = createRequire(join(repo, "package.json"));

/** Polled often: the shared helper looks every 400 ms, which is too coarse to time a start. */
async function pageOf(base) {
  for (const deadline = Date.now() + 60_000; Date.now() < deadline; await sleep(50)) {
    const targets = await fetch(`${base}/json`).then((response) => response.json()).catch(() => []);
    const page = targets.find((target) => target.type === "page" && isCooltoPageUrl(target.url));
    if (page?.webSocketDebuggerUrl) return page;
  }
  throw new Error("No Coolto page");
}

export async function launch(profile, { size = [1280, 820], env: extra = {} } = {}) {
  const port = await freePort();
  const inspect = await freePort();
  const env = Object.fromEntries(Object.entries(process.env)
    .filter(([name]) => !/^(?:COOLTO_|LLM_|OPENAI_|ANTHROPIC_|DEEPSEEK_|ELECTRON_)/u.test(name)));
  const started = Date.now();
  const child = spawn(require("electron"), [
    `--inspect=${inspect}`, ".", `--user-data-dir=${resolve(profile)}`, `--remote-debugging-port=${port}`,
    "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1", "--no-proxy-server",
    "--disable-features=CalculateNativeWinOcclusion", "--disable-backgrounding-occluded-windows",
    "--disable-renderer-backgrounding", "--lang=zh-CN",
  ], { cwd: repo, stdio: "ignore", env: { ...env, LLM_API_KEY: "", ...extra } });
  const close = async () => {
    if (child.exitCode === null) {
      const exited = new Promise((done) => child.once("exit", done));
      spawnSync("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
      await exited;
    }
  };
  try {
    const page = await pageOf(`http://127.0.0.1:${port}`);
    const cdp = await connectCdp(page.webSocketDebuggerUrl);
    await cdp.send("Runtime.enable");
    await cdp.send("Page.enable");
    await cdp.send("Emulation.setFocusEmulationEnabled", { enabled: true });
    await cdp.send("Emulation.setDeviceMetricsOverride",
      { width: size[0], height: size[1], deviceScaleFactor: 1, mobile: false });
    const [node] = await (await fetch(`http://127.0.0.1:${inspect}/json`)).json();
    const main = await connectCdp(node.webSocketDebuggerUrl);
    const app = pageActions(cdp);
    return { app, cdp, main, mainJs: (code) => evaluate(main, code), child, started, close, sleep };
  } catch (error) {
    await close();
    throw error;
  }
}
