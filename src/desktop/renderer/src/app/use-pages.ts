import { ref } from "vue";

/** The pages of the window. The last one is not in the sidebar: a line there leads to it. */
export type AppView = "chat" | "today" | "find_jobs" | "tracker" | "materials" | "agent_tasks";
export type FindJobsTab = "search" | "mine";
export type MaterialsTab = "resumes" | "experiences" | "profile" | "answers" | "files";

/** Which page is shown, and the tab each page with tabs was left at. */
export function usePages(leaveChat: () => void) {
  const activeView = ref<AppView>("chat");
  const findJobsTab = ref<FindJobsTab>("search");
  const materialsTab = ref<MaterialsTab>("resumes");

  function showPage(view: Exclude<AppView, "chat">): void {
    leaveChat();
    activeView.value = view;
  }

  function showFindJobs(tab: FindJobsTab = findJobsTab.value): void {
    findJobsTab.value = tab;
    showPage("find_jobs");
  }

  function showMaterials(tab: MaterialsTab = materialsTab.value): void {
    materialsTab.value = tab;
    showPage("materials");
  }

  return { activeView, findJobsTab, materialsTab, showFindJobs, showMaterials, showPage };
}

export type Pages = ReturnType<typeof usePages>;
