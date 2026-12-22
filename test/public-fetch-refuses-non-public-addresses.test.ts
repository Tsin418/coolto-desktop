import assert from "node:assert/strict";
import { createServer as createHttpServer } from "node:http";
import { createServer as createTcpServer, type AddressInfo } from "node:net";
import test from "node:test";
import { brotliCompressSync, gzipSync } from "node:zlib";

import { fetchPublicHttpsText } from "../src/net/fetch-public-https-text.js";
import {
  incomingToResponse,
  pinnedHttpsFetch,
} from "../src/net/pinned-https-fetch.js";
import { assertPublicHttpsUrl, isPrivateOrLocalIp } from "../src/net/public-https-policy.js";

const NON_PUBLIC = [
  "0.0.0.0", "10.0.0.8", "100.64.0.1", "100.100.100.100", "100.127.255.255", "127.0.0.1",
  "169.254.169.254", "172.16.0.1", "172.31.255.255", "192.0.0.1", "192.0.2.1", "192.88.99.1",
  "192.168.1.1", "198.18.0.1", "198.19.255.255", "198.51.100.7", "203.0.113.7", "224.0.0.1",
  "240.0.0.1", "255.255.255.255",
  "::", "::1", "::7f00:1", "fc00::1", "fd12:3456:789a::1", "fe80::1", "fe80::1%eth0",
  "fec0::1", "ff02::1", "100::1", "2001:db8::1", "3fff::1", "2001::1", "2001:20::1",
  // IPv4 carried inside IPv6: mapped (both spellings), translated, NAT64 and 6to4.
  "::ffff:127.0.0.1", "::ffff:7f00:1", "0:0:0:0:0:ffff:c0a8:0109", "::ffff:0:10.0.0.1",
  "64:ff9b::a9fe:a9fe", "64:ff9b::10.0.0.1", "64:ff9b:1::808:808", "2002:7f00:1::1",
  "2002:c0a8:101::1",
];

const PUBLIC = [
  "8.8.8.8", "1.1.1.1", "100.63.255.255", "100.128.0.1", "172.15.0.1", "172.32.0.1",
  "192.0.1.1", "198.17.255.255", "198.20.0.1", "223.255.255.1",
  "2606:4700:4700::1111", "2400:3200::1", "2001:4860:4860::8888",
  "::ffff:8.8.8.8", "64:ff9b::808:808", "2002:808:808::1",
];

for (const address of NON_PUBLIC) {
  test(`non-public address is refused: ${address}`, () => {
    assert.equal(isPrivateOrLocalIp(address), true);
  });
}

test("public addresses, including NAT64 and mapped forms of them, stay reachable", () => {
  for (const address of PUBLIC) assert.equal(isPrivateOrLocalIp(address), false, address);
});

test("literal non-public URLs are refused before any request", () => {
  for (const url of [
    "https://100.100.100.100/", "https://[::ffff:127.0.0.1]/", "https://[fd00::1]/",
    "https://[64:ff9b::a9fe:a9fe]/", "https://2130706433/", "https://0x7f.1/",
    "https://localhost./", "https://printer.local./",
  ]) {
    assert.throws(() => assertPublicHttpsUrl(url), /内网/u, url);
  }
  assert.equal(assertPublicHttpsUrl("https://8.8.8.8/jobs").hostname, "8.8.8.8");
});

test("a hostname with any non-public DNS answer is never requested", async () => {
  for (const address of ["100.100.100.100", "198.18.0.7", "::ffff:7f00:1", "fd00::5"]) {
    let fetched = false;
    await assert.rejects(fetchPublicHttpsText("https://jobs.example/role", {
      lookup: async () => [{ address: "8.8.8.8" }, { address }],
      fetch: async () => { fetched = true; return htmlPage(); },
    }), /内网/u, address);
    assert.equal(fetched, false, address);
  }
});

test("a fake-IP proxy answer explains itself instead of calling the site internal", async () => {
  await assert.rejects(fetchPublicHttpsText("https://jobs.example/role", {
    lookup: async () => [{ address: "198.18.0.7" }],
    fetch: async () => htmlPage(),
  }), /fake-IP/u);
});

test("each redirect hop is resolved and checked again", async () => {
  const requested: string[] = [];
  await assert.rejects(fetchPublicHttpsText("https://jobs.example/role", {
    lookup: async (host) => [{ address: host === "jobs.example" ? "8.8.8.8" : "100.64.0.9" }],
    fetch: async (url) => {
      requested.push(url);
      return new Response(null, { status: 302, headers: { location: "https://tailnet.example/" } });
    },
  }), /内网/u);
  assert.deepEqual(requested, ["https://jobs.example/role"]);
});

test("the request receives exactly the addresses that were checked", async () => {
  const seen: Array<readonly string[]> = [];
  await fetchPublicHttpsText("https://jobs.example/role", {
    lookup: async () => [{ address: "8.8.8.8" }, { address: "2606:4700:4700::1111" }],
    fetch: async (_url, _init, addresses) => { seen.push(addresses); return htmlPage(); },
  });
  assert.deepEqual(seen, [["8.8.8.8", "2606:4700:4700::1111"]]);
});

// DNS rebinding: a second lookup at connect time could return an internal address.
// `rebind.invalid` never resolves, so reaching the listener proves DNS was not asked again.
test("the default transport connects to the checked address without a second lookup", async () => {
  const server = createTcpServer();
  const hello = new Promise<Buffer>((resolve) => {
    server.on("connection", (socket) => {
      socket.on("error", () => undefined);
      socket.once("data", (data) => { resolve(data); socket.destroy(); });
    });
  });
  const port = await listen(server);
  try {
    await assert.rejects(pinnedHttpsFetch(
      `https://rebind.invalid:${port}/role`,
      { signal: AbortSignal.timeout(5_000) },
      ["127.0.0.1"],
    ));
    const bytes = await Promise.race([
      hello,
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("not reached")), 2_000).unref()),
    ]);
    assert.ok(bytes.includes("rebind.invalid"), "TLS still names the requested host");
  } finally {
    server.close();
  }
});

test("compressed and redirect responses survive the default transport", async () => {
  const body = "<title>工程师</title><p>负责支付系统的开发与维护工作</p>";
  const server = createHttpServer((request, response) => {
    if (request.url === "/moved") {
      response.writeHead(302, { location: "/gzip" }).end();
      return;
    }
    const brotli = request.url === "/br";
    response.writeHead(200, {
      "content-type": "text/html; charset=utf-8",
      "content-encoding": brotli ? "br" : "gzip",
    }).end(brotli ? brotliCompressSync(body) : gzipSync(body));
  });
  const port = await listen(server);
  try {
    for (const path of ["/gzip", "/br"]) {
      const response = await loopback(port, path);
      assert.equal(response.status, 200);
      assert.equal(await response.text(), body);
    }
    const moved = await loopback(port, "/moved");
    assert.equal(moved.status, 302);
    assert.equal(moved.headers.get("location"), "/gzip");
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

async function loopback(port: number, path: string): Promise<Response> {
  const { request } = await import("node:http");
  return new Promise((resolve, reject) => {
    request({ host: "127.0.0.1", port, path, agent: false },
      (incoming) => resolve(incomingToResponse(incoming))).on("error", reject).end();
  });
}

function listen(server: ReturnType<typeof createTcpServer>): Promise<number> {
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () =>
    resolve((server.address() as AddressInfo).port)));
}

function htmlPage(): Response {
  return new Response("<title>Role</title><p>Own the billing API end to end.</p>", {
    status: 200, headers: { "content-type": "text/html" },
  });
}
