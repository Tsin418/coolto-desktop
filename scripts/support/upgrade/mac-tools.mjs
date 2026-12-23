import { spawnSync } from "node:child_process";

/** Runs a command and returns its text; throws with the command and its own words. */
export function command(file, args, { allowFailure = false, timeout = 180_000 } = {}) {
  const result = spawnSync(file, args, { encoding: "utf8", timeout, maxBuffer: 32 * 1024 * 1024 });
  const text = `${result.stdout ?? ""}${result.stderr ?? ""}`.trim();
  if (!allowFailure && (result.error || result.status !== 0)) {
    throw new Error(`${file} ${args.slice(0, 4).join(" ")} failed (${result.error?.message ?? result.status}): ${text}`);
  }
  return { status: result.error ? 1 : result.status, text };
}

/** The keychain entry with the key of the app's data, from the output of `security dump-keychain`. */
export function safeStorageItem(dump) {
  for (const item of dump.split(/^keychain: /mu)) {
    const field = (name) => new RegExp(`"${name}"<blob>="([^"]*)"`, "u").exec(item)?.[1];
    const service = field("svce");
    if (service?.endsWith("Safe Storage")) return { service, account: field("acct") ?? "" };
  }
  return undefined;
}

/** What macOS recognizes an app without a paid certificate by: another one for every build. */
export function codeHash(codesignText) {
  const hash = /^CDHash=([0-9a-f]+)$/mu.exec(codesignText)?.[1];
  if (!hash) throw new Error(`The app has no signature:\n${codesignText}`);
  return hash;
}

/** The mark a browser puts on a download. */
export function quarantineMark(now = new Date()) {
  return `0083;${Math.floor(now.getTime() / 1000).toString(16)};Safari;8E1D3C52-6D0C-4C53-9D0E-1B7D1C3F0A11`;
}
