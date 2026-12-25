import { computed, ref, watch, type Ref } from "vue";

import type { JobPageLink } from "@desktop/types";
import { splitPostings, type PostingPart } from "../../../../jd/several-postings";
import { ipcErrorText } from "../app/ipc-error-text";
import { translate, translateFormat } from "../i18n/locale";
import { desktopApi } from "../lib/desktop-api";
import { jdFormOfPage, jdFormOfPart, linkToRead, type JdFormField, type JdFormModel } from "./jd-form";

/** Fills the job form from a link, or from one of several jobs in the pasted text. */
export function useJdSource(form: Ref<JdFormModel>, typed: Set<JdFormField>, enabled: boolean) {
  const reading = ref(false);
  const notice = ref<string>();
  /** The link that could not be read, and whether the built-in browser can help with it. */
  const failedLink = ref<string>();
  const browserHelps = ref(false);
  const links = ref<JobPageLink[]>([]);
  const parts = ref<PostingPart[]>([]);
  const chosen = ref<number>();
  /** The user took a job out of the list, which then stays up even with one left. */
  const trimmed = ref(false);
  /** What a page or a part filled in, as opposed to what the user typed. */
  const filled = new Set<JdFormField>();
  /** The address of the page whose text is in the form. */
  let readFrom: string | undefined;

  const link = computed(() => enabled && !links.value.length ? linkToRead(form.value) : undefined);
  // What was read from one page, or said about it, is not true of the next link.
  watch(link, (now) => {
    if (now && now !== failedLink.value) forget();
    else if (failedLink.value && !now) notice.value = failedLink.value = undefined;
  });
  const found = computed(() => enabled && !parts.value.length ? splitPostings(form.value.rawText) : parts.value);
  const choices = computed(() => links.value.length ? links.value : found.value.length > 1 || trimmed.value ? found.value : []);
  const shownNotice = computed(() => {
    if (notice.value || links.value.length || !found.value.length) return notice.value;
    const title = chosen.value === undefined ? undefined : found.value[chosen.value]?.title;
    if (title === undefined) return translateFormat("这段文字里有 {count} 个岗位，请选一个。保存后会接着填写其他岗位。", { count: found.value.length });
    return found.value.length > 1
      ? translateFormat("这段文字里还有 {count} 个岗位，正在填写“{title}”。保存后会接着填写其他岗位。", { count: found.value.length, title })
      : translateFormat("接着填写最后一个岗位“{title}”。", { title });
  });

  function fill(next: JdFormModel): void {
    const merged = { ...next };
    for (const field of Object.keys(next) as JdFormField[]) {
      if (field !== "rawText" && typed.has(field) && !filled.has(field)) merged[field] = form.value[field];
      else if (next[field].trim()) { typed.add(field); filled.add(field); }
      else { typed.delete(field); filled.delete(field); }
    }
    form.value = merged;
  }

  async function read(url: string): Promise<void> {
    if (reading.value) return;
    reading.value = true;
    notice.value = failedLink.value = undefined;
    // A page can take seconds. What the user puts in the box meanwhile is theirs to keep.
    const asked = form.value.rawText;
    const replaced = (): boolean => form.value.rawText !== asked;
    try {
      const page = await desktopApi.jobAssets.readJobPage(url);
      if (replaced()) return;
      links.value = page.jobs ?? [];
      parts.value = splitPostings(page.rawText).map((part) => ({ ...part, sourceUrl: page.sourceUrl }));
      chosen.value = undefined;
      if (!page.jobs) { fill(jdFormOfPage(page)); readFrom = page.sourceUrl; }
      if (!parts.value.length) notice.value = translate(page.notice ?? "已从网页读取，请核对后保存。");
    } catch (cause) {
      if (replaced()) return;
      failedLink.value = url;
      // A refused address or a job that is gone is not there either.
      browserHelps.value = /内置浏览器/u.test(String(cause));
      notice.value = ipcErrorText(cause, "读取失败，请稍后再试，或直接粘贴正文");
    } finally {
      reading.value = false;
    }
  }

  async function choose(index: number): Promise<void> {
    const url = links.value[index]?.url;
    if (url) { await read(url); return; }
    if (!parts.value.length) parts.value = found.value;
    const part = parts.value[index];
    if (!part) return;
    chosen.value = index;
    fill(jdFormOfPart(part, part.sourceUrl ?? ""));
  }

  /** Takes one job out of what was recognized; the last one stays. */
  async function drop(index: number): Promise<void> {
    const left = found.value.filter((_part, at) => at !== index);
    if (!left.length) return;
    parts.value = left;
    trimmed.value = true;
    // A form that still holds the whole text, or the job taken out, would save it after all.
    if (left.length === 1 || chosen.value === index) await choose(0);
    else if (chosen.value !== undefined && chosen.value > index) chosen.value -= 1;
  }

  /** The jobs that remain after a save, with the next one already in the form. */
  function resume(rest: PostingPart[]): void {
    parts.value = rest;
    void choose(0);
  }

  /** A new text takes the place of everything that was read before. */
  function forget(): void {
    for (const field of filled) typed.delete(field);
    filled.clear();
    readFrom = undefined;
    notice.value = failedLink.value = chosen.value = undefined;
    links.value = [];
    parts.value = [];
    trimmed.value = false;
  }

  const rest = computed(() => chosen.value === undefined ? [] : parts.value.filter((_part, index) => index !== chosen.value));

  /** Where the text in the form came from; nothing for a job the user typed. */
  const kind = (pasted: boolean): "imported" | "pasted" | undefined =>
    readFrom && form.value.sourceUrl === readFrom ? "imported" : pasted ? "pasted" : undefined;

  return { kind, reading, notice: shownNotice, failedLink, browserHelps, link, choices, chosen, rest, read, choose, drop, resume, forget };
}
