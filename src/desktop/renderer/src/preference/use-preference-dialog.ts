import { computed, ref, toRaw } from "vue";
import type {
  DesktopApi,
  PreferenceDesktopView,
  PreferenceSuggestionV1,
  PreferenceWriteProposalV1,
} from "@desktop/types";
import type { PreferenceMutationInputV1 } from "../../../../preference/types.js";
import { desktopErrorMessage } from "../chat/desktop-error-message";
import { translate } from "../i18n/locale";
import { announceSaved } from "../lib/announce-saved";
import {
  preferenceDraft,
  preferenceFormErrors,
  preferenceInput,
  valueText,
  type PreferenceFormDraft,
} from "./preference-form";

export function usePreferenceDialog(api: DesktopApi) {
  const items = ref<PreferenceDesktopView[]>([]);
  const suggestions = ref<PreferenceSuggestionV1[]>([]);
  const draft = ref<PreferenceFormDraft>();
  const editingId = ref<string>();
  const proposal = ref<PreferenceWriteProposalV1>();
  const error = ref<string>();
  const notice = ref<string>();
  const busy = ref(false);
  const loaded = ref(false);
  /** What the rule will be after the proposal on screen. */
  const outcome = computed(() => {
    const next = proposal.value?.next;
    if (!next || next.deletedAt) return translate("删除后不再生效");
    return next.status === "disabled" ? translate("停用，可以重新启用") : valueText(next.value);
  });

  async function load(): Promise<void> {
    await run(async () => {
      items.value = await api.preferences.list({ includeDisabled: true });
      suggestions.value = await api.preferences.suggestions.list();
      loaded.value = true;
    });
  }

  function beginCreate(): void {
    editingId.value = undefined; draft.value = preferenceDraft();
    proposal.value = undefined; error.value = undefined; notice.value = undefined;
  }

  function beginEdit(item: PreferenceDesktopView): void {
    editingId.value = item.id; draft.value = preferenceDraft(item);
    proposal.value = undefined; error.value = undefined; notice.value = undefined;
  }

  function cancelEdit(): void {
    draft.value = undefined; editingId.value = undefined;
    proposal.value = undefined; error.value = undefined;
  }

  /** Leaves the review step; a form draft, if any, is kept as the user left it. */
  function backToEdit(): void {
    proposal.value = undefined; error.value = undefined;
  }

  async function prepare(): Promise<void> {
    if (!draft.value) return;
    const formErrors = preferenceFormErrors(draft.value);
    if (Object.keys(formErrors).length) { error.value = Object.values(formErrors)[0]; return; }
    await run(async () => {
      const input = preferenceInput(draft.value!);
      proposal.value = editingId.value
        ? await api.preferences.prepareUpdate(editingId.value, input)
        : await api.preferences.prepareCreate(input);
    });
  }

  async function prepareAction(id: string, action: "disable" | "enable" | "delete" | "accept-server" | "reapply"): Promise<void> {
    notice.value = undefined;
    await run(async () => {
      proposal.value = action === "disable" ? await api.preferences.prepareDisable(id)
        : action === "enable" ? await api.preferences.prepareEnable(id)
          : action === "delete" ? await api.preferences.prepareDelete(id)
            : action === "accept-server" ? await api.preferences.prepareAcceptServer(id)
              : await api.preferences.prepareReapply(id);
    });
  }

  async function saveSuggestion(shown: PreferenceSuggestionV1): Promise<void> {
    // The bridge to the host cannot copy a reactive value.
    const suggestion = toRaw(shown);
    notice.value = undefined;
    await run(async () => {
      const input: PreferenceMutationInputV1 = {
        key: suggestion.key, value: suggestion.proposedValue, scope: suggestion.scope,
        priority: 50, source: "behavior_confirmed", sourceSuggestionHash: suggestion.patternHash,
      };
      proposal.value = await api.preferences.prepareCreateFromSuggestion(input, suggestion.id);
    });
  }

  async function confirm(): Promise<void> {
    if (!proposal.value) return;
    await run(async () => {
      await api.preferences.executeProposal(proposal.value!.id);
      notice.value = "已保存";
      announceSaved();
      cancelEdit();
      await load();
    });
  }

  async function rejectSuggestion(id: string): Promise<void> {
    notice.value = undefined;
    await run(async () => {
      await api.preferences.suggestions.reject(id);
      suggestions.value = suggestions.value.filter((item) => item.id !== id);
    });
  }

  async function clearSuppressed(): Promise<void> {
    await run(async () => {
      await api.preferences.suggestions.clearSuppressed();
      suggestions.value = await api.preferences.suggestions.list();
      notice.value = suggestions.value.length ? undefined : "没有可以重新显示的建议";
    });
  }

  async function run(action: () => Promise<void>): Promise<void> {
    busy.value = true; error.value = undefined;
    try { await action(); } catch (reason) {
      error.value = reason instanceof Error ? desktopErrorMessage(reason) : "偏好操作失败";
    } finally { busy.value = false; }
  }

  return {
    items, suggestions, draft, editingId, proposal, outcome, error, notice, busy, loaded,
    load, beginCreate, beginEdit, cancelEdit, backToEdit, prepare, prepareAction, saveSuggestion,
    confirm, rejectSuggestion, clearSuppressed,
  };
}
