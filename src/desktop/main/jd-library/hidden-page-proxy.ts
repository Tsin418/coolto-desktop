/**
 * The only way out of a page opened in the background. Chromium resolves names itself and would
 * connect wherever they point; through this proxy every connection goes to an address that was
 * checked here, so that no page reaches this computer or the local network.
 */
import { createServer, type IncomingMessage } from "node:http";
import { connect as tcpConnect, type AddressInfo } from "node:net";
import type { Duplex } from "node:stream";

import { resolvePublicAddresses, type PublicHttpsLookup } from "../../../net/fetch-public-https-text.js";
import { pinnedLookup } from "../../../net/pinned-https-fetch.js";
import { assertPublicHttpsUrl } from "../../../net/public-https-policy.js";

/** Scripts make up most of a recruiting page; this is far above the usual few megabytes. */
export const HIDDEN_PAGE_MAX_BYTES = 30_000_000;

export interface HiddenPageProxyOptions {
  lookup?: PublicHttpsLookup | undefined;
  /** Opens the connection to an address that passed the check. */
  connect?: ((address: string, port: number) => Duplex) | undefined;
  maxBytes?: number;
  onTooLarge?: () => void;
}

export async function startHiddenPageProxy(options: HiddenPageProxyOptions = {}): Promise<{ port: number; close(): void }> {
  const open = new Set<Duplex>();
  let received = 0;
  let closed = false;
  const keep = (stream: Duplex): void => {
    open.add(stream);
    stream.on("error", () => stream.destroy()).once("close", () => open.delete(stream));
  };
  const close = (): void => {
    closed = true;
    for (const stream of open) stream.destroy();
    server.close();
  };
  // Plain http is never forwarded: only tunnels, which carry TLS from end to end.
  const server = createServer((_request, response) => { response.writeHead(403).end(); });
  server.on("connect", (request: IncomingMessage, client: Duplex, head: Buffer) => {
    keep(client);
    void tunnel(request.url ?? "", client, head).catch(() => client.end("HTTP/1.1 403 Forbidden\r\n\r\n"));
  });

  async function tunnel(target: string, client: Duplex, head: Buffer): Promise<void> {
    const url = assertPublicHttpsUrl(`https://${target}`);
    const addresses = await resolvePublicAddresses(url.hostname, options.lookup);
    if (closed) throw new Error("closed");
    const port = Number(url.port || 443);
    const upstream = options.connect?.(addresses[0]!, port)
      ?? tcpConnect({ host: url.hostname, port, lookup: pinnedLookup(addresses) });
    keep(upstream);
    client.once("close", () => upstream.destroy());
    upstream.once("close", () => client.destroy());
    upstream.once("connect", () => {
      client.write("HTTP/1.1 200 Connection established\r\n\r\n");
      if (head.length) upstream.write(head);
      client.pipe(upstream);
      upstream.on("data", (chunk: Buffer) => {
        received += chunk.length;
        if (received <= (options.maxBytes ?? HIDDEN_PAGE_MAX_BYTES)) { client.write(chunk); return; }
        options.onTooLarge?.();
        close();
      });
    });
  }

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return { port: (server.address() as AddressInfo).port, close };
}
