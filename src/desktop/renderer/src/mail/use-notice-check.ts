import type { DesktopApi, NoticeCheckView, NoticeSaveResult, NoticeTarget } from "@desktop/types";
import { computed, onScopeDispose, ref, watch, type Ref } from "vue";

import { ipcErrorText } from "../app/ipc-error-text";

/** Long enough that typing does not check every letter; a pasted text shows its result at once. */
const TYPING_PAUSE_MS = 350;
export const NEW_APPLICATION = "new";

/** What this computer reads in the notice, checked again whenever the text or its application changes. */
export function useNoticeCheck(api: Pick<DesktopApi, "mailConnections">, text: Ref<string>) {
  const view = ref<NoticeCheckView>();
  const checking = ref(false);
  const saving = ref(false);
  const error = ref<string>();
  /** The id of a saved application, `NEW_APPLICATION`, or empty while the user has to choose. */
  const choice = ref("");
  const companyName = ref("");
  const roleName = ref("");
  let timer: ReturnType<typeof setTimeout> | undefined;
  let latest = 0;

  watch(text, (value, before) => {
    // Another notice is about another application.
    choice.value = "";
    view.value = undefined;
    schedule(Math.abs(value.length - before.length) > 1 ? 0 : TYPING_PAUSE_MS, true);
  });
  onScopeDispose(() => { clearTimeout(timer); latest += 1; });

  function schedule(delay: number, first = false): void {
    clearTimeout(timer);
    latest += 1;
    error.value = undefined;
    if (!text.value.trim()) { view.value = undefined; checking.value = false; return; }
    checking.value = true;
    timer = setTimeout(() => void check(first), delay);
  }

  async function check(first: boolean): Promise<void> {
    const run = latest;
    const target = first ? undefined : chosen();
    try {
      const result = await api.mailConnections.checkNotice({ text: text.value, ...target ? { target } : {} });
      if (run !== latest) return;
      view.value = result;
      if (first) take(result);
    } catch (cause) {
      if (run === latest) error.value = ipcErrorText(cause);
    } finally {
      if (run === latest) checking.value = false;
    }
  }

  function chosen(): NoticeTarget | undefined {
    if (!choice.value) return undefined;
    return choice.value === NEW_APPLICATION
      ? { companyName: companyName.value.trim(), roleName: roleName.value.trim() } : { applicationId: choice.value };
  }

  /** The fields start with what the notice says. */
  function take(result: NoticeCheckView): void {
    if (!result.recognized) return;
    companyName.value = result.names.companyName;
    roleName.value = result.names.roleName;
    choice.value = !result.target ? "" : "applicationId" in result.target ? result.target.applicationId : NEW_APPLICATION;
  }

  function choose(value: string): void { choice.value = value; schedule(0); }
  function rename(field: "companyName" | "roleName", value: string): void {
    (field === "companyName" ? companyName : roleName).value = value;
    schedule(TYPING_PAUSE_MS);
  }

  async function save(): Promise<NoticeSaveResult | undefined> {
    const update = view.value?.recognized ? view.value.update : null;
    if (!update || checking.value || saving.value) return undefined;
    saving.value = true;
    error.value = undefined;
    try { return await api.mailConnections.saveNotice(update.id); }
    catch (cause) {
      const reason = ipcErrorText(cause);
      // What can be saved now may be something else, so it is read again; the reason stays.
      const run = latest += 1;
      await check(false);
      if (run === latest) error.value ??= reason;
      return undefined;
    } finally { saving.value = false; }
  }

  const ready = computed(() => Boolean(view.value?.recognized && view.value.update) && !checking.value && !saving.value);
  return { view, checking, saving, error, choice, companyName, roleName, ready, choose, rename, save };
}
