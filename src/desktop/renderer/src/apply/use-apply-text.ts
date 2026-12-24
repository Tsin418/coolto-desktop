import { computed, onBeforeUnmount, reactive, ref, watch, type Ref } from "vue";

import type { ApplyMessage, ApplyPackage, ApplyResumeChoice, ApplyWay } from "@desktop/types";
import { unfilledParts } from "../../../../apply/unfilled-parts";
import { desktopErrorMessage } from "../chat/desktop-error-message";
import { desktopApi } from "../lib/desktop-api";

type Text = Omit<ApplyMessage, "updatedAt">;
const SAVE_AFTER_MS = 600;

interface ApplyTextInput {
  jdId: string;
  way: Ref<ApplyWay>;
  ready: Ref<ApplyPackage | undefined>;
  resume: Ref<ApplyResumeChoice | undefined>;
}

/** The words for the chosen way: the user's own, those a model wrote, or the plain ones of the app. */
export function useApplyText({ jdId, way, ready, resume }: ApplyTextInput) {
  /** What this page knows better than the store: null is a text the user gave up. */
  const changed = reactive<Partial<Record<ApplyWay, Text | null>>>({});
  const before = ref<{ way: ApplyWay; text: Text | null }>();
  const writing = ref<string>();
  const error = ref("");
  const waiting = new Map<ApplyWay, ReturnType<typeof setTimeout>>();

  const own = computed(() => ownText(way.value));
  const text = computed(() => {
    const plain = ready.value?.templates[way.value];
    return own.value ?? { subject: plain?.subject ?? "", body: plain?.body ?? "", by: "user", sources: [], doubts: [] } satisfies Text;
  });
  const missing = computed(() => unfilledParts(`${text.value.subject}\n${text.value.body}`));
  const canUndo = computed(() => before.value?.way === way.value);

  function ownText(of: ApplyWay): Text | null {
    const known = changed[of];
    return known === undefined ? ready.value?.draft.messages[of] ?? null : known;
  }

  function edit(part: Partial<Pick<Text, "subject" | "body">>): void {
    const next = { ...text.value, ...part, by: "user" as const };
    // A doubt is settled when its words are gone.
    set(way.value, { ...next, doubts: next.doubts.filter((doubt) => next.body.includes(doubt)) });
    before.value = undefined;
  }

  function set(of: ApplyWay, value: Text | null): void {
    changed[of] = value;
    clearTimeout(waiting.get(of));
    waiting.set(of, setTimeout(() => void save(of), SAVE_AFTER_MS));
  }

  async function save(of: ApplyWay): Promise<void> {
    clearTimeout(waiting.get(of));
    if (!waiting.delete(of)) return;
    const value = changed[of];
    const message = value ? { ...value, sources: value.sources.map((item) => ({ ...item })), doubts: [...value.doubts] } : null;
    try { await desktopApi.apply.saveMessage({ jdId, way: of, message }); }
    catch (cause) { error.value = desktopErrorMessage(cause); }
  }
  /** Before anything reads the text elsewhere, or the page goes away. */
  async function flush(): Promise<void> { await Promise.all([...waiting.keys()].map(save)); }

  async function write(wish: string): Promise<void> {
    if (writing.value) return;
    const requestId = crypto.randomUUID();
    const target = way.value;
    const current = ownText(target);
    writing.value = requestId;
    error.value = "";
    try {
      const written = await desktopApi.apply.write({
        requestId, jdId, way: target, resume: resume.value ? { ...resume.value } : null,
        ...(wish.trim() ? { wish: wish.trim(), current: text.value.body } : {}),
      });
      if (writing.value !== requestId) return;
      before.value = { way: target, text: current };
      set(target, { ...written, subject: current?.subject ?? ready.value?.templates[target].subject ?? "", by: "model" });
    } catch (cause) {
      if (writing.value === requestId) error.value = desktopErrorMessage(cause);
    } finally {
      if (writing.value === requestId) writing.value = undefined;
    }
  }

  function stop(): void {
    const requestId = writing.value;
    writing.value = undefined;
    if (requestId) void desktopApi.apply.cancelWrite(requestId).catch(() => undefined);
  }

  function undo(): void {
    if (before.value) set(before.value.way, before.value.text);
    before.value = undefined;
  }
  function usePlain(): void {
    const current = own.value;
    set(way.value, null);
    before.value = { way: way.value, text: current };
  }

  watch(way, () => { stop(); error.value = ""; });
  onBeforeUnmount(() => { stop(); void flush(); });

  return { canUndo, edit, error, flush, missing, own, stop, text, undo, usePlain, write, writing };
}

export type ApplyText = ReturnType<typeof useApplyText>;
