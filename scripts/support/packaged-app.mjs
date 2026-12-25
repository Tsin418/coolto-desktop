import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:net";
import { readFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { connectCdp, findCooltoPage } from "./coolto-desktop-cdp.mjs";
import { pageProblem } from "./packaged-checks/page-reading.mjs";
import { pageActions } from "./packaged-page.mjs";

export const READY_MARKER = "COOLTO_MAIN_BOOTSTRAP_READY";
const QUIT_LIMIT_MS = 10_000;
const MAC = process.platform === "darwin";

export function packagedPaths(appPath) {
  return MAC
    ? { executable: join(appPath, "Contents", "MacOS", basename(appPath, ".app")), resources: join(appPath, "Contents", "Resources") }
    : { executable: join(appPath, "Coolto.exe"), resources: join(appPath, "resources") };
}

/**
 * Starts the packaged app in `profile`, or with the user's own data without one, and drives its
 * page. The release fuses switch the Node inspector off, so everything goes through the renderer,
 * like a user's clicks.
 */
export async function startPackagedApp({ appPath, profile, netLog, env = {}, hostRules = [], args = [] }) {
  const port = await freePort();
  const { executable } = packagedPaths(appPath);
  const clean = Object.fromEntries(Object.entries(process.env)
    .filter(([name]) => !/^(?:COOLTO_|LLM_|OPENAI_|ANTHROPIC_|DEEPSEEK_|ELECTRON_)/u.test(name)));
  const child = spawn(executable, [
    ...(profile ? [`--user-data-dir=${profile}`] : []),
    `--remote-debugging-port=${port}`,
    `--log-net-log=${netLog}`,
    // Whatever the app might ask for on its own fails here instead of leaving this computer.
    // Without a proxy, which would look the names up itself.
    // `hostRules` come first: they send named hosts to a stand-in on this computer.
    `--host-resolver-rules=${[...hostRules, "MAP * ~NOTFOUND", "EXCLUDE 127.0.0.1"].join(", ")}`,
    ...args,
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
  // Every process of the app names its profile folder, whose random parent folder is ours alone.
  const mark = profile ? basename(dirname(profile)) : appPath;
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
    const problems = [];
    const session = await connectCdp(page.webSocketDebuggerUrl, (event) => {
      const problem = pageProblem(event);
      if (problem) problems.push(problem);
    });
    for (const domain of ["Runtime", "Page", "Log"]) await session.send(`${domain}.enable`);
    await actAsFocused(session);
    const windows = async () => (await (await fetch(`${base}/json`)).json()).filter(({ type }) => type === "page");
    return {
      ...pageActions(session),
      /** Errors the page wrote to its console, and exceptions nobody caught. */
      problems,
      output: () => output,
      running: () => child.exitCode === null,
      /** The addresses of all open windows and tabs. */
      windows: async () => (await windows()).map(({ url }) => url),
      /** Another window or tab of the app, by its address. */
      async page(what, matches, timeoutMs = 20_000) {
        const deadline = Date.now() + timeoutMs;
        for (;;) {
          const targets = await windows();
          const found = targets.find((target) => matches(target.url));
          if (found) {
            const opened = await connectCdp(found.webSocketDebuggerUrl);
            await actAsFocused(opened);
            return pageActions(opened);
          }
          if (Date.now() > deadline) {
            throw new Error(`Waited ${timeoutMs / 1000}s for: ${what}. Open: ${targets.map((target) => target.url).join(", ")}`);
          }
          await sleep(200);
        }
      },
      /** Quits like the menu does, so that everything pending is written, and says how long it took. */
      async quit() {
        await logIsWritten(session, base, netLog);
        const started = Date.now();
        if (MAC) child.kill("SIGTERM"); // Electron turns it into an ordinary quit.
        else {
          const version = await (await fetch(`${base}/json/version`)).json();
          const browser = await connectCdp(version.webSocketDebuggerUrl);
          void browser.send("Browser.close").catch(() => undefined);
        }
        const code = await Promise.race([exited, sleep(QUIT_LIMIT_MS).then(() => "timeout")]);
        const seconds = (Date.now() - started) / 1000;
        if (code === "timeout") {
          // Afterwards nobody can ask it any more what it was waiting for.
          const answer = (question) => Promise.race([question, sleep(3_000, "no answer")]).catch((error) => error.message);
          const open = await answer(windows().then((targets) => targets.map(({ url }) => url).join(", ") || "none"));
          const text = String(await answer(pageActions(session).text())).slice(0, 1_500);
          session.close();
          kill();
          throw new Error(`The app did not quit within ${QUIT_LIMIT_MS / 1000} seconds. Open windows: ${open}. The page:\n${text}`);
        }
        session.close();
        if (code !== 0 && code !== "SIGTERM") throw new Error(`The app quit with code ${code}`);
        await noProcessLeft(mark);
        return `${seconds.toFixed(1)}s, no process left`;
      },
      /** Waits until the app has ended by itself, for an update or because it was closed from outside. */
      async ended(timeoutMs) {
        const code = await Promise.race([exited, sleep(timeoutMs).then(() => "timeout")]);
        session.close();
        if (code === "timeout") throw new Error(`The app was still running after ${timeoutMs / 1000}s`);
        return code;
      },
      /** A process that is still ending holds the data folder, and the next start would give up. */
      gone: () => noProcessLeft(mark),
      kill,
    };
  } catch (error) {
    kill();
    throw new Error(`${failure?.message ?? error.message}\n--- output of the app ---\n${output.slice(-6000)}`);
  }
}

/** On a build machine another program may be in front, and a page without the focus ignores typed text. */
const actAsFocused = (session) => session.send("Emulation.setFocusEmulationEnabled", { enabled: true });

/** Helpers end just after the app itself; one that stays would hold the profile and the next update. */
async function noProcessLeft(mark) {
  const deadline = Date.now() + 5_000;
  for (;;) {
    const left = processesOf(mark);
    if (!left.length) return;
    if (Date.now() > deadline) throw new Error(`Still running after the app quit:\n${left.join("\n")}`);
    await sleep(500);
  }
}

function processesOf(mark) {
  const listed = MAC
    ? spawnSync("ps", ["-axww", "-o", "pid=,command="], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 })
    : spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
      "[Console]::OutputEncoding = [Text.Encoding]::UTF8; Get-CimInstance Win32_Process | ForEach-Object { \"$($_.ProcessId) $($_.CommandLine)\" }"],
    { encoding: "utf8", windowsHide: true, maxBuffer: 32 * 1024 * 1024 });
  if (listed.status !== 0) throw new Error(`Cannot list the processes: ${listed.error?.message ?? listed.stderr}`);
  return listed.stdout.split(/\r?\n/u).filter((line) => line.includes(mark)).map((line) => line.trim().slice(0, 300));
}

/**
 * The app ends its network process while it quits, and the last entries of the log are lost then.
 * Entries are written in order: once this request is in the file, so is everything before it.
 */
async function logIsWritten(session, base, netLog) {
  const { frameTree } = await session.send("Page.getFrameTree");
  const url = `${base}/json/version?before-quit`;
  for (const deadline = Date.now() + 10_000; Date.now() < deadline; await sleep(50)) {
    await session.send("Network.loadNetworkResource",
      { frameId: frameTree.frame.id, url, options: { disableCache: true, includeCredentials: false } });
    if ((await readFile(netLog, "utf8").catch(() => "")).includes(url)) return;
  }
  throw new Error(`The network log ${netLog} does not grow`);
}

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
