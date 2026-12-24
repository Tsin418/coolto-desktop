import { nextTick, ref, watch } from "vue";

import type { ExperienceImportResultArtifact } from "../../../../import/result-artifact.js";
import type { ExperienceImportFocus } from "../experiences/experience-import-focus";
import type { Pages } from "./use-pages";

interface ExperienceImportNavigationOptions {
  pages: Pick<Pages, "activeView" | "materialsTab" | "showMaterials">;
  /** False when that conversation cannot be shown now; the user was told why. */
  selectConversation: (conversationId: string) => Promise<boolean>;
}

export function useExperienceImportNavigation(
  options: ExperienceImportNavigationOptions,
) {
  const focus = ref<ExperienceImportFocus>();

  function open(
    conversationId: string | undefined,
    artifact: ExperienceImportResultArtifact,
  ): void {
    if (!conversationId || !artifact.saved.length) return;
    focus.value = {
      conversationId,
      proposalId: artifact.proposalId,
      experienceIds: artifact.saved.map((item) => item.experienceId),
    };
    options.pages.showMaterials("experiences");
  }

  async function returnToConversation(): Promise<void> {
    const origin = focus.value;
    if (!origin) return;
    if (!await options.selectConversation(origin.conversationId)) return;
    await nextTick();
    document.getElementById(resultElementId(origin.proposalId))
      ?.scrollIntoView({ block: "center", behavior: "smooth" });
  }

  function clear(): void {
    focus.value = undefined;
  }

  const onScreen = () => options.pages.activeView.value === "materials" &&
    options.pages.materialsTab.value === "experiences";
  watch(onScreen, (shown) => { if (!shown) clear(); });

  return { clear, focus, open, returnToConversation };
}

export function resultElementId(proposalId: string): string {
  return `experience-import-result-${proposalId}`;
}
