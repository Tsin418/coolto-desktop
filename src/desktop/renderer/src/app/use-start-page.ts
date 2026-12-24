import { ref, watch, type Ref } from "vue";

import type { DesktopApi } from "../../../shared/types.js";
import { aiReady } from "../settings/ai-ready.js";
import type { AppView } from "./use-pages.js";

type StartApi = Pick<DesktopApi,
  "aiProvider" | "applications" | "deliveryResumeFiles" | "experiences" | "library">;

/** The chat guides through the first steps; "today" has nothing to show before there is something. */
export async function startPage(api: StartApi): Promise<"today" | "chat"> {
  const saved = async (count: Promise<number>): Promise<boolean> => (await count.catch(() => 0)) > 0;
  const [ready, ...material] = await Promise.all([
    aiReady(api),
    saved(api.applications.list({ limit: 1 }).then(({ items }) => items.length)),
    saved(api.applications.references().then(({ jds }) => jds.length)),
    saved(api.experiences.search({ status: "active", limit: 1 }).then(({ items }) => items.length)),
    saved(api.library.list().then((resumes) => resumes.length)),
    saved(api.deliveryResumeFiles.list().then((files) => files.length)),
  ]);
  return ready && material.some(Boolean) ? "today" : "chat";
}

/** Chooses the page a start opens at. True while it reads: the window waits rather than jump. */
export function useStartPage(
  workspaceReady: Ref<boolean>,
  activeView: Ref<AppView>,
  api: StartApi,
  /** A card in the last chat waits for the user: that comes first. */
  cardWaits: () => boolean = () => false,
): Ref<boolean> {
  const choosing = ref(false);
  let latest = 0;

  watch(workspaceReady, async (ready) => {
    const request = ++latest;
    choosing.value = ready && !cardWaits();
    if (!choosing.value) return;
    const page = await startPage(api).catch(() => "chat" as const);
    if (request !== latest) return;
    // A notification may have opened another page meanwhile.
    if (activeView.value === "chat") activeView.value = page;
    choosing.value = false;
  }, { flush: "sync" });

  return choosing;
}
