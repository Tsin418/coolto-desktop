import type { ActiveTabContext } from "./browser-page-operator.js";
import { runPageScript } from "./browser-page-script.js";

export interface BrowserFrameSummary {
  sameOriginFrames: number;
  crossOriginFrames: number;
  openShadowRoots: number;
}

/** Host-derived frame topology; page content never supplies this trust signal. */
export async function readBrowserFrameSummary(
  context: ActiveTabContext,
): Promise<BrowserFrameSummary> {
  const main = context.webContents.mainFrame;
  const expectedOrigin = context.origin;
  if (!main || main.isDestroyed() || main.detached || !expectedOrigin ||
      main.origin !== expectedOrigin) throw new Error("frame_topology_unavailable");
  const actualMainOrigin = await runPageScript(context.webContents, "location.origin", { frame: main });
  if (actualMainOrigin !== expectedOrigin) throw new Error("frame_topology_unavailable");
  const children = main.framesInSubtree.filter((frame) => frame !== main);
  const processId = main.osProcessId;
  if (!Number.isSafeInteger(processId) || children.some((frame) =>
    frame.isDestroyed() || frame.detached ||
    !Number.isSafeInteger(frame.osProcessId) || frame.osProcessId !== processId,
  )) throw new Error("frame_topology_unavailable");
  for (const frame of children) {
    let actualOrigin: unknown;
    try { actualOrigin = await runPageScript(context.webContents, "location.origin", { frame }); }
    catch { throw new Error("frame_topology_unavailable"); }
    if (actualOrigin !== frame.origin) throw new Error("frame_topology_unavailable");
  }
  const sameOrigin = children.filter((frame) => frame.origin === expectedOrigin);
  return {
    sameOriginFrames: sameOrigin.length,
    crossOriginFrames: children.length - sameOrigin.length,
    openShadowRoots: 0,
  };
}
