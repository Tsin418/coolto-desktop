import type { DesktopApi } from "../../../shared/types.js";
import { isLoopbackAddress } from "../../../../agent/provider-address.js";

/** Unknown is not "missing": an unreadable setting must not send the user to the settings. */
export async function aiReady(api: Pick<DesktopApi, "aiProvider">): Promise<boolean> {
  const provider = await api.aiProvider.get().catch(() => undefined);
  return !provider || provider.hasApiKey || isLoopbackAddress(provider.baseUrl);
}
