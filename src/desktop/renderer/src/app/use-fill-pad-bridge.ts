/** What the fill window asks of this window: go on after a record, and show where to fill a gap. */
import { onBeforeUnmount, onMounted, watch } from "vue";

import type { AppShell } from "./use-app-shell";

export function useFillPadBridge(
  shell: AppShell, guardNavigation: (action: () => unknown) => void, firstUse: () => boolean,
): void {
  const { fillPad } = shell.desktopApi;
  let stopRecorded: (() => void) | undefined;
  let stopShowPage: (() => void) | undefined;
  onMounted(() => {
    stopRecorded = fillPad.onRecorded(async ({ jdId, applicationId, name, undone }) => {
      if (undone) return shell.undoneElsewhere(applicationId);
      const next = await shell.recordedElsewhere(jdId, applicationId, name);
      const carried = shell.applyQueue.state.value?.carried;
      if (next) await fillPad.follow({ jdId: next, ...(carried ? { carried: { ...carried } } : {}) }).catch(() => undefined);
    });
    stopShowPage = fillPad.onShowPage((page) => guardNavigation(() => shell.showMaterials(page)));
  });
  onBeforeUnmount(() => { stopRecorded?.(); stopShowPage?.(); });
  // The first steps of a new workspace are not the place for a second window.
  watch(firstUse, (blocking) => { if (blocking) void fillPad.close().catch(() => undefined); });
}
