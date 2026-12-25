import { onBeforeUnmount, onMounted } from "vue";

import type { ApplicationCreateInput, BrowserDesktopApi } from "@desktop/types";

/** Clicks in the browser window that the main window answers: show a saved job, or open the record form. */
export function useBrowserAppRequests(
  api: Pick<BrowserDesktopApi, "onAppRequest">,
  app: {
    /** False when the user wants to stay, as with experiences that are not saved. */
    mayLeave(): Promise<boolean>;
    openJob(jdId: string): unknown;
    recordApplication(initial: Partial<ApplicationCreateInput>): unknown;
  },
): void {
  let unsubscribe: (() => void) | undefined;
  onMounted(() => {
    unsubscribe = api.onAppRequest((request) => {
      void app.mayLeave().then((may) => {
        if (!may) return;
        if (request.kind === "open-job") app.openJob(request.jdId);
        else app.recordApplication(request.initial);
      });
    });
  });
  onBeforeUnmount(() => unsubscribe?.());
}
