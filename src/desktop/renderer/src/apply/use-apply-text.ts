import { computed, onBeforeUnmount, reactive, ref, watch, type Ref } from "vue";

import type { ApplyMessage, ApplyPackage, ApplyResumeChoice, ApplyWay } from "@desktop/types";
import { APPLY_WAYS } from "../../../../apply/apply-types";
import { unfilledParts } from "../../../../apply/unfilled-parts";
import { saveBeforeLeaving } from "../app/save-before-leaving";
import { desktopErrorMessage } from "../chat/desktop-error-message";
import { desktopApi } from "../lib/desktop-api";
import { unsavedApplyWork } from "./unsaved-apply-work";

type Saved = Omit<ApplyMessage, "updatedAt">;
const SAVE_AFTER_MS = 600;
const UNTOUCHED: Saved = { subject: null, body: null, by: "user", sources: [], doubts: [] };

interface ApplyTextInput {
  jdId: string;
  way: Ref<ApplyWay>;
  ready: Ref<ApplyPackage | undefined>;
  resume: Ref<ApplyResumeChoice | undefined>;
  /** What the job is called, brackets and all. */
  jobName?: Ref<string>;
}

/** The words for the chosen way: the user's own, those a model wrote, or the plain ones of the app. */
export function useApplyText({ jdId, way, ready, resume, jobName }: ApplyTextInput) {
  /** What this page knows better than the store: null is a text the user gave up. */
  const changed = reactive<Partial<Record<ApplyWay, Saved | null>>>({});
  /** The text a model, or a step back, took the place of. The subject is never part of that. */
  const before = ref<{ way: ApplyWay; text: Saved }>();
  const writing = ref<string>();
  const error = ref("");
  let notSaved = "";
  const waiting = new Map<ApplyWay, ReturnType<typeof setTimeout> | undefined>();
  const keyOf = (of: ApplyWay): string => `${jdId} ${of}`;
  for (const of of APPLY_WAYS) {
    if (!unsavedApplyWork.has(keyOf(of))) continue;
    changed[of] = unsavedApplyWork.get(keyOf(of)) as Saved | null;
    waiting.set(of, undefined);
  }

  const saved = computed(() => savedText(way.value) ?? UNTOUCHED);
  const text = computed(() => {
    const plain = ready.value?.templates[way.value];
    const { subject, body, ...rest } = saved.value;
    return { ...rest, subject: subject ?? plain?.subject ?? "", body: body ?? plain?.body ?? "" };
  });
  /** The text is not the plain one of the app. */
  const own = computed(() => saved.value.body !== null);
  const missing = computed(() => unfilledParts(text.value.body, jobName?.value));
  const canUndo = computed(() => before.value?.way === way.value);

  function savedText(of: ApplyWay): Saved | null {
    const known = changed[of];
    return known === undefined ? ready.value?.draft.messages[of] ?? null : known;
  }

  function edit(part: Partial<Record<"subject" | "body", string>>): void {
    const { by, doubts, ...rest } = saved.value;
    const next = { ...rest, ...part, by: part.body === undefined ? by : "user" as const };
    // A doubt is settled when its words are gone.
    set(way.value, { ...next, doubts: doubts.filter((doubt) => next.body?.includes(doubt)) });
  }

  /** Puts a text in place of the one that is there, which stays one step back. */
  function replace(of: ApplyWay, next: Omit<Saved, "subject">): void {
    const current = savedText(of) ?? UNTOUCHED;
    before.value = { way: of, text: current };
    set(of, current.subject === null && next.body === null ? null : { ...next, subject: current.subject });
  }

  function set(of: ApplyWay, value: Saved | null): void {
    changed[of] = value;
    clearTimeout(waiting.get(of));
    waiting.set(of, setTimeout(() => void save(of), SAVE_AFTER_MS));
  }

  async function save(of: ApplyWay): Promise<void> {
    clearTimeout(waiting.get(of));
    if (!waiting.delete(of)) return;
    const value = changed[of];
    // Field by field: a text that was read back also carries the time it was saved, which is refused.
    const message = value ? { subject: value.subject, body: value.body, by: value.by,
      sources: value.sources.map(({ id, title }) => ({ id, title })), doubts: [...value.doubts] } : null;
    unsavedApplyWork.set(keyOf(of), value);
    try {
      await desktopApi.apply.saveMessage({ jdId, way: of, message });
      if (changed[of] === value) unsavedApplyWork.delete(keyOf(of));
      if (error.value === notSaved) error.value = "";
    } catch (cause) {
      error.value = notSaved = desktopErrorMessage(cause);
      unsavedApplyWork.set(keyOf(of), changed[of]);
      // The next step, or leaving, tries once more.
      if (!waiting.has(of)) waiting.set(of, undefined);
    }
  }
  /** Before anything reads the text elsewhere, or the page goes away. */
  async function flush(): Promise<void> { await Promise.all([...waiting.keys()].map(save)); }

  async function write(wish: string): Promise<void> {
    if (writing.value) return;
    const requestId = crypto.randomUUID();
    const target = way.value;
    writing.value = requestId;
    error.value = "";
    try {
      const written = await desktopApi.apply.write({
        requestId, jdId, way: target, resume: resume.value ? { ...resume.value } : null,
        ...(wish.trim() ? { wish: wish.trim(), current: text.value.body } : {}),
      });
      if (writing.value !== requestId) return;
      replace(target, { ...written, by: "model" });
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
    if (before.value?.way === way.value) replace(way.value, before.value.text);
  }
  function usePlain(): void { replace(way.value, UNTOUCHED); }

  watch(way, () => { stop(); error.value = ""; });
  // What could not be saved the last time is tried again.
  if (waiting.size > 0) void flush();
  const forget = saveBeforeLeaving(flush);
  onBeforeUnmount(() => { forget(); stop(); void flush(); });

  return { canUndo, edit, error, flush, missing, own, stop, text, undo, usePlain, write, writing };
}

export type ApplyText = ReturnType<typeof useApplyText>;
