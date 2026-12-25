import { computed, onScopeDispose, ref, watch, type Ref } from "vue";

import type { JobPageLink } from "@desktop/types";
import { LONGEST_TEXT, MAX_POSTINGS, splitPostings } from "../../../../jd/several-postings";
import { ipcErrorText } from "../app/ipc-error-text";
import { translate, translateFormat } from "../i18n/locale";
import { desktopApi } from "../lib/desktop-api";
import { fillFromText, formOfListed, jdFormOfPage, linkToRead, type JdFormField, type JdFormModel, type ListedPart } from "./jd-form";
import { OPENING_IN_BACKGROUND, useJobPageOpening } from "./use-job-page-opening";

/** Fills the job form from a link, or from one of several jobs in the pasted text. */
export function useJdSource(form: Ref<JdFormModel>, typed: Set<JdFormField>, enabled: boolean) {
  const reading = ref(false);
  const pages = useJobPageOpening();
  let cancelled = false;
  /** The link being read just now. */
  const asking = ref<string>();
  // A closed dialog leaves no page open behind it.
  onScopeDispose(() => { if (reading.value) pages.stop(); });
  const notice = ref<string>();
  /** The link that could not be read, and whether the built-in browser can help with it. */
  const failedLink = ref<string>();
  const browserHelps = ref(false);
  const links = ref<JobPageLink[]>([]);
  const parts = ref<ListedPart[]>([]);
  const chosen = ref<number>();
  /** The texts of the jobs the user does not want; they stay in the list and can be ticked again. */
  const leftOut = ref<ReadonlySet<string>>(new Set());
  /** The user said that the text is one job after all. */
  const whole = ref(false);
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
  const split = computed(() => enabled && !whole.value && !parts.value.length ? splitPostings(form.value.rawText) : []);
  /** The box is full, so the last job of the text ends anywhere: it is left out, and named to be pasted again. */
  const dropped = ref<string>();
  const cutOff = computed(() => form.value.rawText.length >= LONGEST_TEXT && split.value.length > 2 ? split.value.at(-1)!.title : undefined);
  const found = computed<ListedPart[]>(() => split.value.length ? (cutOff.value === undefined ? split.value : split.value.slice(0, -1)) : parts.value);
  /** The open job is listed, and saved with the others, as the form shows it. */
  const listed = computed(() => found.value.map((part, index) => index === chosen.value ? { ...part, form: form.value } : part));
  const choices = computed(() => links.value.length ? links.value : listed.value.length > 1 ? listed.value : []);
  const shownNotice = computed(() => {
    if (asking.value && pages.opening.value.has(asking.value)) return translate(OPENING_IN_BACKGROUND);
    if (notice.value || links.value.length || !found.value.length) return notice.value;
    const title = chosen.value === undefined ? undefined : found.value[chosen.value]?.title;
    // Still true with one of the jobs open.
    const unread = cutOff.value ?? dropped.value;
    const cut = unread === undefined ? "" : ` ${translateFormat("这段文字太长，从最后一个“{title}”起没有读全：存下这些后，从它开始再贴一次。", { title: unread })}`;
    if (title === undefined) {
      const said = translateFormat("认出 {count} 个岗位，核对后一起存下；要改哪个就点开它。", { count: found.value.length });
      // What stands beyond the limit is not listed, and the user has to know.
      if (cut) return said + cut;
      if (found.value.length < MAX_POSTINGS) return said;
      const last = formOfListed(found.value.at(-1)!);
      return `${said} ${translateFormat("一次最多认 {max} 个，读到“{title}”为止；后面如果还有，存下这些后从它后面再贴一次。", {
        max: MAX_POSTINGS, title: [last.title, last.company].filter(Boolean).join(" · "),
      })}`;
    }
    return (found.value.length > 1
      ? translateFormat("这段文字里还有 {count} 个岗位，正在填写“{title}”。保存后会接着填写其他岗位。", { count: found.value.length, title })
      : translateFormat("接着填写最后一个岗位“{title}”。", { title })) + cut;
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
    cancelled = false;
    asking.value = url;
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
      // A company the user typed is kept, and then nothing was filled in for it.
      const remembered = page.companyFrom && form.value.company === page.company ? [translate("公司是按你之前存的岗位填的，请核对。")] : [];
      if (!parts.value.length) notice.value = [translate(page.notice ?? "已从网页读取，请核对后保存。"), ...remembered].join(" ");
    } catch (cause) {
      if (replaced() || cancelled) return;
      failedLink.value = url;
      // A refused address or a job that is gone is not there either.
      browserHelps.value = /内置浏览器/u.test(String(cause));
      notice.value = ipcErrorText(cause, "读取失败，请稍后再试，或直接粘贴正文");
    } finally {
      reading.value = false;
      asking.value = undefined;
      pages.done(url);
    }
  }

  function cancel(): void {
    cancelled = true;
    pages.stop();
  }

  async function choose(index: number): Promise<void> {
    const url = links.value[index]?.url;
    if (url) { await read(url); return; }
    if (!found.value[index]) return;
    dropped.value = cutOff.value ?? dropped.value;
    parts.value = listed.value;
    const part = parts.value[index]!;
    chosen.value = index;
    if (leftOut.value.has(part.text)) toggle(index);
    // Nothing goes along from the job that was open: a company typed there is not this one's.
    const next = { ...formOfListed(part) };
    typed.clear();
    filled.clear();
    for (const field of Object.keys(next) as JdFormField[]) {
      if (next[field].trim()) filled.add(field);
      if (part.form || next[field].trim()) typed.add(field);
    }
    form.value = next;
  }

  function takeWhole(): void {
    parts.value = [];
    whole.value = true;
    form.value = fillFromText(form.value, typed, []);
  }

  function toggle(index: number): void {
    const text = found.value[index]?.text;
    if (text === undefined) return;
    const next = new Set(leftOut.value);
    if (!next.delete(text)) next.add(text);
    leftOut.value = next;
  }

  /** The jobs that remain after a save, with the next one already in the form. */
  function resume(rest: ListedPart[]): void {
    parts.value = rest;
    void choose(0);
  }

  /** A new text takes the place of everything that was read before. */
  function forget(): void {
    for (const field of filled) typed.delete(field);
    filled.clear();
    readFrom = undefined;
    notice.value = failedLink.value = chosen.value = dropped.value = undefined;
    links.value = [];
    parts.value = [];
    leftOut.value = new Set();
    whole.value = false;
  }

  const rest = computed(() => chosen.value === undefined ? [] : parts.value.filter(({ text }, index) => index !== chosen.value && !leftOut.value.has(text)));

  /** Where the text in the form came from; nothing for a job the user typed. */
  const kind = (pasted: boolean): "imported" | "pasted" | undefined =>
    readFrom && form.value.sourceUrl === readFrom ? "imported" : pasted ? "pasted" : undefined;

  return { kind, reading, notice: shownNotice, failedLink, browserHelps, link, choices, chosen, rest, read, cancel, choose, leftOut, toggle, whole, takeWhole, resume, forget };
}
