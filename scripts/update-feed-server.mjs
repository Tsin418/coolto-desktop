#!/usr/bin/env node
/**
 * Local feed server for update simulation (Section G-1), http://127.0.0.1:8099.
 * It serves a directory twice, with no-cache headers:
 *   /<file>  as a plain feed, for COOLTO_UPDATE_FEED_URL=http://127.0.0.1:8099
 *   /<owner>/<repo>/releases/...  as GitHub Releases answers, for an app-update.yml with
 *     provider: github, host: 127.0.0.1:8099, protocol: http, owner, repo
 * The release is named v<version of latest*.yml>. COOLTO_UPDATE_FEED_TAG names it when the
 * directory has no latest*.yml, which plays a release without installers.
 *
 * Usage: node scripts/update-feed-server.mjs [feed-dir] [port]
 */
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";

const feedDir = resolve(process.argv[2] ?? "dist-electron/update-feed");
const port = Number(process.argv[3] ?? process.env.COOLTO_UPDATE_FEED_PORT ?? 8099);
const GITHUB = /^\/(?:api\/v3\/repos\/)?([\w.-]+)\/([\w.-]+)\/releases(\.atom|\/latest|\/download\/[^/]+\/.+)$/u;
const contentTypes = new Map([
  [".yml", "text/yaml"],
  [".yaml", "text/yaml"],
  [".json", "application/json"],
]);

const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url ?? "/", "http://127.0.0.1");
  const reply = (status, body, type = "text/plain") => {
    response.writeHead(status, {
      "Content-Type": type,
      "Content-Length": Buffer.byteLength(body),
      "Cache-Control": "no-store",
    });
    response.end(body);
    console.log(`[feed] ${status} ${pathname} (${Buffer.byteLength(body)} bytes)`);
  };
  try {
    const github = GITHUB.exec(pathname);
    const action = github?.[3];
    if (action === ".atom") return reply(200, await releasesAtom(github[1], github[2]), "application/atom+xml");
    if (action === "/latest") return reply(200, JSON.stringify({ tag_name: await releaseTag() }), "application/json");
    const relative = action
      ? action.slice(`/download/${await releaseTag()}/`.length)
      : pathname.slice(1);
    if (action && !action.startsWith(`/download/${await releaseTag()}/`)) return reply(404, "Not Found");
    const filePath = resolve(join(feedDir, decodeURIComponent(relative)));
    if (!filePath.startsWith(feedDir + sep)) return reply(403, "Forbidden");
    if (!(await stat(filePath)).isFile()) return reply(404, "Not Found");
    const type = contentTypes.get(extname(filePath)) ?? "application/octet-stream";
    return reply(200, await readFile(filePath), type);
  } catch (error) {
    if (error.code !== "ENOENT") console.error(`[feed] ${pathname}: ${error.message}`);
    return reply(404, "Not Found");
  }
});

async function releaseTag() {
  if (process.env.COOLTO_UPDATE_FEED_TAG) return process.env.COOLTO_UPDATE_FEED_TAG;
  for (const name of ["latest.yml", "latest-mac.yml"]) {
    const text = await readFile(join(feedDir, name), "utf8").catch(() => "");
    const version = /^version: ['"]?([^'"\s]+)/mu.exec(text)?.[1];
    if (version) return `v${version}`;
  }
  throw new Error(`No latest*.yml in ${feedDir}; set COOLTO_UPDATE_FEED_TAG`);
}

async function releasesAtom(owner, repo) {
  const tag = await releaseTag();
  return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>${tag}</title>
<link rel="alternate" type="text/html" href="https://github.com/${owner}/${repo}/releases/tag/${tag}"/>
<content type="html">local simulation</content></entry></feed>`;
}

server.listen(port, "127.0.0.1", () => {
  console.log(`Update feed server listening at http://127.0.0.1:${port}`);
  console.log(`Serving directory: ${feedDir}`);
});
