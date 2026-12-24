import type { DesktopApi } from "@desktop/types";
import { isConnected } from "./connect-provider";

/** Unknown is not "missing": a setting that cannot be read must not send the user to the settings. */
export async function aiReady(api: Pick<DesktopApi, "aiProvider">): Promise<boolean> {
  const provider = await api.aiProvider.get().catch(() => undefined);
  return !provider || isConnected(provider);
}
