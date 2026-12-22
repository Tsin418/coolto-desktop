import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:net";
import { readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { captureScreenshot, connectCdp, evaluate, findCooltoPage } from "./coolto-desktop-cdp.mjs";

export const READY_MARKER = "COOLTO_MAIN_BOOTSTRAP_READY";
const MAC = process.platform === "darwin";

export function packagedPaths(appPath) {
  return MAC
    ? { executable: join(appPath, "Contents", "MacOS", basename(appPath, ".app")), resources: join(appPath, "Contents", "Resources") }
    : { executable: join(appPath, "Coolto.exe"), resources: join(appPath, "resources") };
}

/**
 * Starts the packaged app in `profile` and drives its page. The release fuses switch the Node
 * inspector off, so everything goes through the renderer, like a user's clicks.
 */
export async function startPackagedApp({ appPath, profile, netLog, env = {} }) {
  const port = await freePort();
  const { executable } = packagedPaths(appPath);
  const clean = Object.fromEntries(Object.entries(process.env)
    .filter(([name]) => !/^(?:COOLTO_|LLM_|OPENAI_|ANTHROPIC_|DEEPSEEK_|ELECTRON_)/u.test(name)));
  const child = spawn(executable, [
    `--user-data-dir=${profile}`,
    `--remote-debugging-port=${port}`,
    `--log-net-log=${netLog}`,
    // Whatever the app might ask for on its own fails here instead of leaving this computer.
    // Without a proxy, which would look the names up itself.
    "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
    "--no-proxy-server",
    // A window behind others, as on a build machine, must keep painting.
    "--disable-features=CalculateNativeWinOcclusion",
    "--disable-backgrounding-occluded-windows",
    "--disable-renderer-backgrounding",
    // Build machines are English; the check then switches to the Chinese labels it looks for.
    "--lang=en-US",
  ], {
    env: { ...clean, COOLTO_INSTALLER_SMOKE: "1", ELECTRON_ENABLE_LOGGING: "1", ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  for (const pipe of [child.stdout, child.stderr]) pipe.on("data", (chunk) => { output += chunk.toString(); });
  let failure;
  child.once("error", (error) => { failure = error; });
  const exited = new Promise((done) => child.once("exit", (code, signal) => done(code ?? signal)));
  const kill = () => {
    if (!child.pid || child.exitCode !== null) return;
    if (MAC) child.kill("SIGKILL");
    else spawnSync("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
  };
  try {
    const base = `http://127.0.0.1:${port}`;
    const page = await Promise.race([
      findCooltoPage(base, 60_000),
      exited.then((code) => { throw new Error(`The app quit while starting (code ${code})`); }),
    ]);
    const session = await connectCdp(page.webSocketDebuggerUrl);
    await session.send("Runtime.enable");
    await session.send("Page.enable");
    return {
      ...pageActions(session),
      output: () => output,
      running: () => child.exitCode === null,
      /** Quits like the menu does, so that everything pending is written. */
      async quit() {
        if (MAC) child.kill("SIGTERM"); // Electron turns it into an ordinary quit.
        else {
          const version = await (await fetch(`${base}/json/version`)).json();
          const browser = await connectCdp(version.webSocketDebuggerUrl);
          void browser.send("Browser.close").catch(() => undefined);
        }
        const code = await Promise.race([exited, sleep(20_000).then(() => "timeout")]);
        session.close();
        if (code === "timeout") { kill(); throw new Error("The app did not quit within 20 seconds"); }
        if (code !== 0 && code !== "SIGTERM") throw new Error(`The app quit with code ${code}`);
      },
      kill,
    };
  } catch (error) {
    kill();
    throw new Error(`${failure?.message ?? error.message}\n--- output of the app ---\n${output.slice(-6000)}`);
  }
}

function pageActions(session) {
  const js = (expression) => evaluate(session, expression);
  const actions = {
    js,
    session,
    text: () => js("document.body.innerText"),
    shot: (path) => captureScreenshot(session, path),
    async until(what, expression, timeoutMs = 20_000) {
      const deadline = Date.now() + timeoutMs;
      for (;;) {
        const value = await js(expression);
        if (value) return value;
        if (Date.now() > deadline) throw new Error(`Waited ${timeoutMs / 1000}s for: ${what}`);
        await sleep(200);
      }
    },
    /** Clicks the visible control with this CSS selector or this exact label, with the mouse. */
    async click(target, timeoutMs = 10_000) {
      const place = () => actions.until(`a clickable "${target}"`, `(${locate})(${JSON.stringify(target)})`, timeoutMs);
      let point = await place();
      // Lists scroll and cards slide in: click where the control has come to rest.
      for (let before; before?.x !== point.x || before?.y !== point.y;) {
        before = point;
        await sleep(150);
        point = await place();
      }
      for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) {
        await session.send("Input.dispatchMouseEvent", {
          type, x: point.x, y: point.y, clickCount: 1,
          button: type === "mouseMoved" ? "none" : "left", buttons: type === "mousePressed" ? 1 : 0,
        });
      }
      await sleep(300);
    },
    async fill(selector, text) {
      await actions.click(selector);
      await js(`document.querySelector(${JSON.stringify(selector)}).select()`);
      await session.send("Input.insertText", { text });
      await sleep(100);
    },
    /** The language is a setting of the page; reading it again takes a reload. */
    async useChinese() {
      await js("localStorage.setItem('coolto-locale', 'zh-CN'); window.beforeReload = true");
      await session.send("Page.reload");
      for (let attempt = 0; attempt < 100; attempt += 1) {
        // The page cannot answer while it is being replaced.
        if (await js("!window.beforeReload && document.body.innerText.length > 40").catch(() => false)) return;
        await sleep(200);
      }
      throw new Error("The page did not come back after a reload");
    },
    async chooseFile(selector, path) {
      const { root } = await session.send("DOM.getDocument", { depth: 0 });
      const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
      if (!nodeId) throw new Error(`No file field ${selector}`);
      await session.send("DOM.setFileInputFiles", { nodeId, files: [path] });
    },
    async dropFile(selector, path) {
      const point = await actions.until(`a place to drop on: ${selector}`, `(${locate})(${JSON.stringify(selector)})`);
      const data = { items: [], files: [path], dragOperationsMask: 1 };
      for (const type of ["dragEnter", "dragOver", "drop"]) {
        await session.send("Input.dispatchDragEvent", { type, x: point.x, y: point.y, data });
      }
    },
  };
  return actions;
}

/** Runs in the page. */
const locate = String(function locate(target) {
  const isSelector = /^(?:[a-z]*\[|[.#])/u.test(target);
  const label = (element) => (element.innerText.trim() || element.getAttribute("aria-label") || "")
    .replace(/\s+/gu, " ");
  const element = isSelector
    ? document.querySelector(target)
    : [...document.querySelectorAll("button,[role=button],[role=tab],[role=menuitem],a")]
      .filter((item) => item.getClientRects().length)
      .findLast((item) => label(item) === target);
  if (!element || element.disabled) return null;
  element.scrollIntoView({ block: "nearest" });
  const box = element.getBoundingClientRect();
  if (!box.width || !box.height) return null;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const top = document.elementFromPoint(x, y);
  return top && (element.contains(top) || top.contains(element)) ? { x, y } : null;
});

/** Addresses the app's own network stack was asked for, without its internal schemes. */
export async function requestedHosts(netLog) {
  const text = await readFile(netLog, "utf8").catch(() => "");
  if (!text) throw new Error(`The app wrote no network log to ${netLog}`);
  const hosts = new Set();
  for (const [, host] of text.matchAll(/"(?:url|original_url)":"(?:https?|wss?):\/\/([^/"]+)/gu)) hosts.add(host);
  return [...hosts].sort();
}

export function freePort() {
  return new Promise((resolvePort, rejectPort) => {
    const server = createServer();
    server.once("error", rejectPort);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolvePort(port));
    });
  });
}
