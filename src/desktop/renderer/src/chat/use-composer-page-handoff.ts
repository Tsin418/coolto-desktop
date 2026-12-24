import { onBeforeUnmount, onMounted, ref, watch } from "vue";

import type { BrowserPageHandoffNavigationRequest } from
  "../../../../browser/browser-agent-task-navigation.js";
import { formInstruction, isFormIntent } from "../../../../browser/form-instructions.js";
import { plainPageTitle } from "../../../../browser/plain-page-title.js";
import { buildAnalyzeJdPageInstruction } from
  "../../../../job-assets/job-action-instruction.js";
import { publishBrowserPageHandoff, subscribeBrowserPageHandoff } from
  "../browser/browser-page-handoff-channel";
import { translateSentences } from "../i18n/host-sentences";
import { translateFormat } from "../i18n/locale";
import { labelled } from "./request-label";

/**
 * What the browser hands to the chat. While an answer is being written it waits for its turn: the
 * click must not be lost. Only the last page waits, as that is the one the user looks at now.
 */
const LINES = {
  fill_form: "填写申请表：{what}", press_next: "核对完了，接着填下一页", next_page: "接着填下一页：{what}", pressed: "按钮处理好了，接着做：{what}",
} as const;

export function useComposerPageHandoff(input: {
  draft(text: string): void;
  analyze(text: string): void;
  blocked(): boolean;
  /** Whether this chat is the one that filled the page before. */
  filledHere?(): boolean;
}) {
  const held = ref<BrowserPageHandoffNavigationRequest>();
  let lastSequence = 0;
  let unsubscribe: (() => void) | undefined;

  function deliver({ page }: BrowserPageHandoffNavigationRequest): void {
    const title = plainPageTitle(page.title);
    if (isFormIntent(page.intent)) {
      const text = labelled(formInstruction(page, page.intent, title, translateFormat), {
        line: LINES[page.intent],
        doing: "填申请表", company: page.job?.company, role: page.job?.title, what: page.job ? undefined : title,
      });
      // Another chat knows nothing of the form; there the user decides whether to send it.
      if (page.intent === "fill_form" || input.filledHere?.() !== false) input.analyze(text);
      else input.draft(text);
    } else if (page.intent === "analyze_jd") {
      input.analyze(labelled(translateSentences(buildAnalyzeJdPageInstruction(title, page.url)),
        { line: "存下这个岗位：{what}", doing: "看岗位", what: title }));
    }
    else input.draft(translateFormat("请使用这个页面作为上下文：{title}\n{url}", { title, url: page.url }));
  }

  watch(() => input.blocked(), (blocked) => {
    const request = held.value;
    if (blocked || !request) return;
    held.value = undefined;
    deliver(request);
  });
  onMounted(() => {
    unsubscribe = subscribeBrowserPageHandoff((request) => {
      if (request.sequence === lastSequence) return;
      lastSequence = request.sequence;
      if (input.blocked()) held.value = request;
      else deliver(request);
    });
  });
  onBeforeUnmount(() => {
    unsubscribe?.();
    // The user went to another page of the app; the chat takes it up when it is shown again.
    if (held.value) publishBrowserPageHandoff(held.value);
  });

  return { held, drop: () => { held.value = undefined; } };
}
