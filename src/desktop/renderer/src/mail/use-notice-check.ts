import type { DesktopApi, NoticeCheckView, NoticeManualKind, NoticeSaveResult, NoticeTarget } from "@desktop/types";
import { computed, onScopeDispose, ref, watch, type Ref } from "vue";

import { offerForm, offerOf, type OfferForm } from "../tracker/offer-form";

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
  /** The saved interview the user picked where the notice leaves it open; empty until then. */
  const round = ref("");
  /** The interview to call off, once the user has said; until then the only one that fits. */
  const cancel = ref("");
  /** The time the user types where the notice tells none, and what it is the time of. */
  const manualAs = ref("");
  const manualAt = ref("");
  /** The terms of an offer as the user left them; typing a name must not undo a correction. */
  const offer = ref<OfferForm>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let latest = 0;

  watch(text, (value, before) => {
    // Another notice is about another application.
    choice.value = "";
    round.value = "";
    cancel.value = "";
    manualAs.value = "";
    manualAt.value = "";
    view.value = undefined;
    offer.value = undefined;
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
    const manual = !first && (manualAs.value || manualAt.value) ? view.value?.manual : undefined;
    const as = (manualAs.value || manual?.as) as NoticeManualKind;
    const typed = manual ? { as, at: as === "booking" ? "" : manualAt.value.slice(0, 16) } : undefined;
    try {
      const result = await api.mailConnections.checkNotice({
        text: text.value, ...target ? { target } : {}, ...!first && round.value ? { round: round.value } : {},
        ...!first && cancel.value ? { cancel: cancel.value } : {},
        ...typed ? { manual: typed } : {},
      });
      if (run !== latest) return;
      view.value = result;
      if (first) take(result);
      if (result.recognized && result.offer) offer.value ??= offerForm(result.offer.values, result.offer.periodUnknown);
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
    const found = result.recognized ? result : result.manual;
    if (!found) return;
    companyName.value = found.names.companyName;
    roleName.value = found.names.roleName;
    choice.value = !found.target ? "" : "applicationId" in found.target ? found.target.applicationId : NEW_APPLICATION;
  }

  /** Another application has terms of its own stored. */
  function choose(value: string): void { choice.value = value; round.value = ""; cancel.value = ""; offer.value = undefined; schedule(0); }
  function pickRound(value: string): void { round.value = value; schedule(0); }
  function setTime(field: "as" | "at", value: string): void {
    // A time picked from the list is a time of a talk, also while "到链接里选" was shown.
    if (field === "at" && manualAs.value === "booking") manualAs.value = "";
    if (field === "at" && !manualAs.value && view.value?.manual?.as === "booking") {
      manualAs.value = view.value.manual.kinds.find((item) => item !== "booking") ?? "";
    }
    (field === "as" ? manualAs : manualAt).value = value;
    round.value = "";
    offer.value = undefined;
    schedule(field === "as" ? 0 : TYPING_PAUSE_MS);
  }
  function pickCancel(value: string): void { cancel.value = value; schedule(0); }
  function rename(field: "companyName" | "roleName", value: string): void {
    (field === "companyName" ? companyName : roleName).value = value;
    schedule(TYPING_PAUSE_MS);
  }

  async function save(): Promise<NoticeSaveResult | undefined> {
    const update = view.value?.recognized ? view.value.update : null;
    if (!update || checking.value || saving.value || offerMissing()) return undefined;
    saving.value = true;
    error.value = undefined;
    try {
      const terms = withTerms() ? offerOf(offer.value!) : undefined;
      return terms ? await api.mailConnections.saveNotice(update.id, terms)
        : await api.mailConnections.saveNotice(update.id);
    }
    catch (cause) {
      const reason = ipcErrorText(cause);
      // What can be saved now may be something else, so it is read again; the reason stays.
      const run = latest += 1;
      await check(false);
      // That the picked interview is gone is what the question above the choices says by itself.
      const gone = view.value?.recognized && view.value.pick?.why === "gone";
      if (run === latest && !gone) error.value ??= reason;
      return undefined;
    } finally { saving.value = false; }
  }

  const withTerms = (): boolean => Boolean(view.value?.recognized && view.value.offer && offer.value);
  /** Reads the same text again, such as after a save was taken back; what the user picked stays. */
  const recheck = (): void => { round.value = ""; schedule(0); };
  /** A salary without its month or year cannot be saved. */
  const offerMissing = (): boolean => withTerms() && !offerOf(offer.value!);
  const ready = computed(() => Boolean(view.value?.recognized && view.value.update) && !checking.value &&
    !saving.value && !offerMissing());
  return {
    view, checking, saving, error, choice, companyName, roleName, round, offer, manualAs, manualAt,
    ready, choose, pickRound, pickCancel, setTime, rename, save, recheck,
  };
}
