import { SyncPayloadCodec } from "../../src/desktop/main/sync/payload-codec.js";

/**
 * Runs `write` the way 0.1.27 stored it: every operation kept the whole content it had written.
 * This version only keeps a digest of it.
 */
export async function asOlderVersion<T>(write: () => Promise<T>): Promise<T> {
  const { digest } = SyncPayloadCodec.prototype;
  SyncPayloadCodec.prototype.digest = SyncPayloadCodec.prototype.encode;
  try { return await write(); } finally { SyncPayloadCodec.prototype.digest = digest; }
}
