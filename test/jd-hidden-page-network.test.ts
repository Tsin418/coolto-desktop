import assert from "node:assert/strict";
import { connect, createServer, type AddressInfo, type Socket } from "node:net";
import { test } from "node:test";

import { allowedInHiddenPage, asksForServiceWorker, mayMoveTo, sandboxedHeaders } from "../src/desktop/main/jd-library/hidden-page-guard.js";
import { startHiddenPageProxy } from "../src/desktop/main/jd-library/hidden-page-proxy.js";

/** A server on this computer stands in for the site; only what the proxy lets through reaches it. */
async function site(t: { after(run: () => void): void }) {
  const seen: string[] = [];
  const open = new Set<Socket>();
  const server = createServer((socket) => {
    open.add(socket);
    socket.on("error", () => undefined);
    socket.on("data", (data) => { seen.push(data.toString()); socket.write("answer"); });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  t.after(() => { for (const socket of open) socket.destroy(); server.close(); });
  return { seen, dial: () => connect((server.address() as AddressInfo).port, "127.0.0.1") };
}

/** Sends what a browser sends to its proxy and returns the status line, then optionally more. */
async function ask(port: number, request: string, then = ""): Promise<string> {
  return new Promise((resolve) => {
    let got = "";
    const socket = connect(port, "127.0.0.1", () => socket.write(request));
    socket.on("data", (data) => {
      got += data.toString();
      if (then && got.includes("\r\n\r\n")) { socket.write(then); then = ""; return; }
      if (!got.startsWith("HTTP/1.1 200") || got.endsWith("answer")) socket.end();
    });
    socket.on("error", () => resolve(got));
    socket.on("close", () => resolve(got));
  });
}
const tunnel = (target: string) => `CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\n\r\n`;

test("the background page reaches a public site, and only over a tunnel", async (t) => {
  const real = await site(t);
  const proxy = await startHiddenPageProxy({ lookup: async () => [{ address: "93.184.216.34" }], connect: real.dial });
  t.after(() => proxy.close());
  assert.match(await ask(proxy.port, tunnel("jobs.fieldmoss.io:443"), "hello"), /200[\s\S]*answer$/u);
  assert.deepEqual(real.seen, ["hello"]);
  assert.match(await ask(proxy.port, "GET http://jobs.fieldmoss.io/ HTTP/1.1\r\nHost: jobs.fieldmoss.io\r\n\r\n"), /^HTTP\/1\.1 403/u);
});

test("the background page never reaches this computer or the local network", async (t) => {
  const real = await site(t);
  let answers = [{ address: "10.0.0.7" }];
  const dialled: string[] = [];
  const proxy = await startHiddenPageProxy({ lookup: async () => answers, connect: (address) => { dialled.push(address); return real.dial(); } });
  t.after(() => proxy.close());
  for (const target of ["127.0.0.1:443", "[::1]:443", "localhost:443", "169.254.169.254:443", "192.168.1.1:8443", "printer.local:443", "user@evil.io:443"]) {
    assert.match(await ask(proxy.port, tunnel(target)), /^HTTP\/1\.1 403/u, target);
  }
  // A public name that answers with an address inside, also as one of several.
  assert.match(await ask(proxy.port, tunnel("rebound.fieldmoss.io:443")), /403/u);
  answers = [{ address: "93.184.216.34" }, { address: "127.0.0.1" }];
  assert.match(await ask(proxy.port, tunnel("mixed.fieldmoss.io:443")), /403/u);
  assert.deepEqual([dialled, real.seen], [[], []]);
});

test("a page that sends too much is cut off and reported", async (t) => {
  const real = await site(t);
  let tooLarge = false;
  const proxy = await startHiddenPageProxy({
    lookup: async () => [{ address: "93.184.216.34" }], connect: real.dial, maxBytes: 4, onTooLarge: () => { tooLarge = true; },
  });
  t.after(() => proxy.close());
  assert.doesNotMatch(await ask(proxy.port, tunnel("jobs.fieldmoss.io:443"), "hello"), /answer/u);
  assert.equal(tooLarge, true);
});

test("only public https and what the page holds itself is requested", () => {
  const allowed = ["https://app.mokahr.com/x", "wss://push.fieldmoss.io/socket", "data:text/plain,1", "blob:https://app.mokahr.com/1", "about:blank"];
  const refused = [
    "http://app.mokahr.com/x", "ws://push.fieldmoss.io", "https://127.0.0.1/x", "https://localhost:3000/", "https://[::1]/",
    "https://192.168.0.1/admin", "wss://10.1.1.1/", "https://nas.local/", "https://user:pass@fieldmoss.io/", "file:///c:/x", "weixin://dl", "ftp://fieldmoss.io/a",
  ];
  for (const url of allowed) assert.equal(allowedInHiddenPage(url), true, url);
  for (const url of refused) assert.equal(allowedInHiddenPage(url), false, url);
});

test("every document is sandboxed: no pop-ups, dialogs, printing, downloads or forms", () => {
  const headers = sandboxedHeaders({ "content-security-policy": ["default-src 'self'"], "content-type": ["text/html"] });
  assert.deepEqual(headers["content-security-policy"], ["default-src 'self'", "sandbox allow-scripts allow-same-origin"]);
  assert.deepEqual(sandboxedHeaders({ "Content-Security-Policy": ["img-src *"] })["Content-Security-Policy"], ["img-src *", "sandbox allow-scripts allow-same-origin"]);
});

test("no document can ask the system for a passkey, a device or a permission, whatever the site allows itself", () => {
  const headers = sandboxedHeaders({ "Permissions-Policy": ["publickey-credentials-get=*, bluetooth=*"], "feature-policy": ["camera *"], "x-other": ["1"] });
  assert.deepEqual(Object.keys(headers).sort(), ["content-security-policy", "permissions-policy", "x-other"]);
  const policy = headers["permissions-policy"]!.join();
  for (const feature of ["publickey-credentials-get", "publickey-credentials-create", "bluetooth", "usb", "camera", "clipboard-write", "fullscreen"]) {
    assert.ok(policy.includes(`${feature}=()`), feature);
  }
});

test("the page moves on only to addresses that come with headers, and no service worker answers in their place", () => {
  assert.equal(mayMoveTo("https://app.mokahr.com/x"), true);
  for (const url of ["blob:https://app.mokahr.com/1", "data:text/html,x", "about:blank", "https://127.0.0.1/", "http://app.mokahr.com/"]) assert.equal(mayMoveTo(url), false, url);
  assert.equal(asksForServiceWorker({ "Service-Worker": "script" }), true);
  assert.equal(asksForServiceWorker({ Accept: "text/html" }), false);
});
