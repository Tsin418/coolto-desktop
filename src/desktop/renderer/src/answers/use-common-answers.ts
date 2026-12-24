import { computed, ref } from "vue";

import { isLoopbackAddress } from "../../../../agent/provider-address.js";
import { ANSWER_CATEGORY_LABELS, type AnswerVaultCategory } from "../../../../agent-task/answer-vault-types.js";
import type { CommonAnswer, DesktopApi } from "../../../shared/types.js";
import { desktopErrorMessage } from "../chat/desktop-error-message.js";
import { askAboutKeptText } from "../app/open-forms.js";
import { translate, translateFormat } from "../i18n/locale.js";
import { announce } from "../lib/announce.js";
import { announceSaved } from "../lib/announce-saved.js";
import { answerDraft, answerInput, matchesSearch, type AnswerDraft } from "./answer-form.js";
import { openSuggestions, type AnswerSuggestion } from "./answer-suggestions.js";

const ORDER = Object.keys(ANSWER_CATEGORY_LABELS) as AnswerVaultCategory[];
const messageOf = (reason: unknown): string =>
  reason instanceof Error ? desktopErrorMessage(reason) : "这一步没有完成，请重试";

/** Kept outside the page: half-written text is still there after a look at another page. */
const editing = ref<AnswerDraft>();
/** One number per opened form, so that the next form starts with empty fields. */
const session = ref(0);
/** The form as it was opened, to know whether something was written since. */
const opened = ref("");
const changed = computed(() => editing.value !== undefined && JSON.stringify(editing.value) !== opened.value);
askAboutKeptText(() => changed.value ? translate(editing.value!.id ? "修改回答" : "新增回答") : undefined);

export function useCommonAnswers(api: DesktopApi) {
  const items = ref<CommonAnswer[]>([]);
  const loaded = ref(false);
  const busy = ref(false);
  const error = ref<string>();
  const search = ref("");
  const removed = ref<CommonAnswer>();
  const canAskModel = ref(false);

  const shown = computed(() => items.value.filter((item) =>
    item.id === editing.value?.id || matchesSearch(item, search.value)));
  const groups = computed(() => ORDER.flatMap((category) => {
    const answers = shown.value.filter((item) => item.category === category);
    return answers.length ? [{ category, label: ANSWER_CATEGORY_LABELS[category], answers }] : [];
  }));
  const suggestions = computed(() => openSuggestions(editing.value ? [...items.value, editing.value] : items.value));

  async function load(): Promise<void> {
    error.value = undefined;
    try {
      await refresh();
      loaded.value = true;
    } catch (reason) { error.value = messageOf(reason); }
    const provider = await api.aiProvider.get().catch(() => undefined);
    canAskModel.value = Boolean(provider && (provider.hasApiKey || isLoopbackAddress(provider.baseUrl)));
  }

  /** Text written for an answer that was deleted meanwhile goes on as a new one. */
  async function refresh(): Promise<void> {
    items.value = await api.answers.list();
    const draft = editing.value;
    if (draft?.id && !itemOf(draft)) { delete draft.id; delete draft.updatedAt; }
  }
  const itemOf = (draft: AnswerDraft) => items.value.find(({ id }) => id === draft.id);

  /** The message said what happened to the answer; saving once more is then meant that way. */
  async function catchUp(): Promise<void> {
    await refresh();
    const now = editing.value && itemOf(editing.value);
    if (now) editing.value!.updatedAt = now.updatedAt;
  }

  /** False when the open form still has something unsaved, which stays. */
  function write(from: Parameters<typeof answerDraft>[0] = {}): boolean {
    if (!mayLeaveForm()) return false;
    error.value = undefined;
    removed.value = undefined;
    editing.value = answerDraft(from);
    opened.value = JSON.stringify(editing.value);
    session.value += 1;
    return true;
  }

  function mayLeaveForm(): boolean {
    if (changed.value) error.value = "请先保存或取消正在写的这一条";
    return !changed.value;
  }

  function cancel(): void {
    editing.value = undefined;
    error.value = undefined;
  }

  /** What the profile already says about it is a better start than an empty box. */
  async function start(suggestion: AnswerSuggestion, question: string): Promise<boolean> {
    if (!mayLeaveForm()) return false;
    const profile = suggestion.category === "salary_range" || suggestion.category === "availability" ||
      suggestion.category === "portfolio" || suggestion.category === "languages"
      ? await api.profile.get().catch(() => undefined) : undefined;
    const answer = suggestion.category === "salary_range" ? profile?.expectedSalary
      : suggestion.category === "availability" ? profile?.availability
        : suggestion.category === "languages" ? profile?.languages?.join("、")
          : profile?.personalWebsite ?? profile?.githubUrl;
    return write({ category: suggestion.category, question, answer: answer ?? "" });
  }

  async function save(draft: AnswerDraft): Promise<boolean> {
    const done = await run(async () => {
      const saved = await api.answers.save(answerInput(draft));
      editing.value = undefined;
      await refresh();
      if (!matchesSearch(saved, search.value)) search.value = "";
      announceSaved();
    });
    if (!done && editing.value) await catchUp().catch(() => undefined);
    return done;
  }

  async function remove(item: CommonAnswer): Promise<void> {
    await run(async () => {
      await api.answers.remove(item.id);
      items.value = items.value.filter(({ id }) => id !== item.id);
      removed.value = item;
      announce(translateFormat("已删除「{question}」", { question: item.question }));
    });
  }

  async function undoRemove(): Promise<void> {
    const item = removed.value;
    if (!item) return;
    await run(async () => {
      await api.answers.save({ ...answerInput(answerDraft({ ...item, id: "", updatedAt: "" })), restore: item.id });
      await refresh();
      removed.value = undefined;
      announceSaved();
    });
  }

  async function run(action: () => Promise<void>): Promise<boolean> {
    busy.value = true; error.value = undefined;
    try { await action(); return true; } catch (reason) { error.value = messageOf(reason); return false; }
    finally { busy.value = false; }
  }

  return {
    items, loaded, busy, error, search, editing, session, changed, removed, canAskModel, shown, groups, suggestions,
    load, write, start, cancel, save, remove, undoRemove,
  };
}
