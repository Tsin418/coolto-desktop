import type { IncomingMessage } from "node:http";
import { request, type RequestOptions } from "node:https";
import { isIP } from "node:net";
import { Readable, type Transform } from "node:stream";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";

/**
 * GET over a connection pinned to addresses the caller has already checked. A plain `fetch`
 * resolves the name a second time when it connects, so a hostile DNS server could pass the
 * check with a public address and then answer with an internal one (DNS rebinding).
 */
export function pinnedHttpsFetch(
  url: string,
  init: RequestInit,
  addresses: readonly string[],
): Promise<Response> {
  const headers = Object.fromEntries(new Headers(init.headers));
  const options: RequestOptions = {
    method: "GET",
    agent: false,
    lookup: pinnedLookup(addresses),
    headers: { "accept-encoding": "gzip, deflate, br", ...headers },
    ...(init.signal ? { signal: init.signal } : {}),
  };
  return new Promise((resolve, reject) => {
    request(url, options, (incoming) => {
      try {
        resolve(incomingToResponse(incoming));
      } catch (error) {
        incoming.destroy();
        reject(error as Error);
      }
    }).on("error", reject).end();
  });
}

export function pinnedLookup(addresses: readonly string[]): NonNullable<RequestOptions["lookup"]> {
  const records = addresses.map((address) => ({ address, family: isIP(address) }));
  return (_hostname, options, callback) => {
    const usable = records.filter((record) => !options.family || record.family === options.family);
    const first = usable[0];
    if (!first) {
      callback(Object.assign(new Error("No verified address"), { code: "ENOTFOUND" }), "");
    } else if (options.all) {
      callback(null, usable);
    } else {
      callback(null, first.address, first.family);
    }
  };
}

/** Web Response over a Node response, decompressed the way `fetch` does it. */
export function incomingToResponse(incoming: IncomingMessage): Response {
  const status = incoming.statusCode ?? 0;
  const headers = new Headers();
  for (const [name, value] of Object.entries(incoming.headers)) {
    if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(", ") : value);
  }
  if ([204, 205, 304].includes(status) || (status >= 300 && status < 400)) {
    incoming.destroy();
    return new Response(null, { status, headers });
  }
  const decoder = decoderFor(headers.get("content-encoding"));
  // An aborted transfer must surface as a failed read, not as a page that ends early.
  if (decoder) incoming.on("error", (error) => decoder.destroy(error)).pipe(decoder);
  const stream = decoder ?? incoming;
  stream.on("error", () => undefined).on("close", () => incoming.destroy());
  const body = Readable.toWeb(stream) as unknown as ConstructorParameters<typeof Response>[0];
  return new Response(body, { status, headers });
}

function decoderFor(encoding: string | null): Transform | undefined {
  switch (encoding?.trim().toLowerCase()) {
    case "gzip": case "x-gzip": return createGunzip();
    case "deflate": return createInflate();
    case "br": return createBrotliDecompress();
    default: return undefined;
  }
}
