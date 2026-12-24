import { Briefcase, ClipboardPaste, FileSearch, Send, Sparkles } from "@lucide/vue";
import { ref, watch } from "vue";

export type QuickAction = "add-job" | "match" | "generate" | "notice" | "record";

/** What people come to the chat for, in the order of an application. */
export const QUICK_ACTIONS = [
  { id: "add-job", label: "粘贴岗位", icon: Briefcase, needsModel: false },
  { id: "match", label: "匹配岗位", icon: FileSearch, needsModel: true },
  { id: "generate", label: "写岗位简历", icon: Sparkles, needsModel: true },
  { id: "notice", label: "粘贴通知", icon: ClipboardPaste, needsModel: false },
  { id: "record", label: "记录投递", icon: Send, needsModel: false },
] as const satisfies ReadonlyArray<{ id: QuickAction; label: string; icon: unknown; needsModel: boolean }>;

const STORAGE_KEY = "coolto-quick-actions";

/** Whether the row is folded away; this computer remembers it. */
export function useQuickActionsFolded() {
  const folded = ref(localStorage.getItem(STORAGE_KEY) === "folded");
  watch(folded, (value) => {
    if (value) localStorage.setItem(STORAGE_KEY, "folded");
    else localStorage.removeItem(STORAGE_KEY);
  });
  return folded;
}
