import { computed, ref } from "vue";

import { isLoopbackAddress } from "../../../../agent/provider-address.js";
import { ANSWER_CATEGORY_LABELS, type AnswerVaultCategory } from "../../../../agent-task/answer-vault-types.js";
import type { CommonAnswer, DesktopApi } from "../../../shared/types.js";
import { desktopErrorMessage } from "../chat/desktop-error-message.js";
import { translateFormat } from "../i18n/locale.js";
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

export function useCommonAnswers(api: DesktopApi) {
  const items = ref<CommonAnswer[]>([]);
  const loaded = ref(false);
  const busy = ref(false);
  const error = ref<string>();
  const search = ref("");
  const removed = ref<CommonAnswer>();
  const canAskModel = ref(false);

  const shown = computed(() => items.value.filter((item) => matchesSearch(item, search.value)));
  const groups = computed(() => ORDER.flatMap((category) => {
    const answers = shown.value.filter((item) => item.category === category);
    return answers.length ? [{ category, label: ANSWER_CATEGORY_LABELS[category], answers }] : [];
  }));
  const suggestions = computed(() => openSuggestions(editing.value ? [...items.value, editing.value] : items.value));

  async function load(): Promise<void> {
    error.value = undefined;
    try {
      items.value = await api.answers.list();
      loaded.value = true;
    } catch (reason) { error.value = messageOf(reason); }
    const provider = await api.aiProvider.get().catch(() => undefined);
    canAskModel.value = Boolean(provider && (provider.hasApiKey || isLoopbackAddress(provider.baseUrl)));
  }

  function write(from: Parameters<typeof answerDraft>[0] = {}): void {
    error.value = undefined;
    removed.value = undefined;
    editing.value = answerDraft(from);
    session.value += 1;
  }

  /** What the profile already says about it is a better start than an empty box. */
  async function start(suggestion: AnswerSuggestion, question: string): Promise<void> {
    const profile = suggestion.category === "salary_range" || suggestion.category === "availability" ||
      suggestion.category === "portfolio" || suggestion.category === "languages"
      ? await api.profile.get().catch(() => undefined) : undefined;
    const answer = suggestion.category === "salary_range" ? profile?.expectedSalary
      : suggestion.category === "availability" ? profile?.availability
        : suggestion.category === "languages" ? profile?.languages?.join("、")
          : profile?.personalWebsite ?? profile?.githubUrl;
    write({ category: suggestion.category, question, answer: answer ?? "" });
  }

  async function save(draft: AnswerDraft): Promise<boolean> {
    return run(async () => {
      await api.answers.save(answerInput(draft));
      items.value = await api.answers.list();
      editing.value = undefined;
      announceSaved();
    });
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
      await api.answers.save(answerInput(answerDraft({ ...item, id: "", updatedAt: "" })));
      items.value = await api.answers.list();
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
    items, loaded, busy, error, search, editing, session, removed, canAskModel, shown, groups, suggestions,
    load, write, start, save, remove, undoRemove,
  };
}
