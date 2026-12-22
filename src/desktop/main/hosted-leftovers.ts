import { rm } from "node:fs/promises";
import { join } from "node:path";

/** 0.1.27 and earlier wrote these for a server this app no longer talks to. */
const HOSTED_LEFTOVERS = [
  "auth", // the saved sign-in
  "privacy", // consent and account deletion records
  join("sync", "device-identities.coolto"),
];

/** Nothing writes these files any more, but they stay on updated computers until a clear. */
export async function removeHostedLeftovers(userData: string): Promise<void> {
  for (const name of HOSTED_LEFTOVERS) {
    await rm(join(userData, name), { recursive: true, force: true, maxRetries: 5 });
  }
}
