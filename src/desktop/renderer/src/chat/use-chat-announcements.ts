import { watch, type Ref } from "vue";

import type { ConversationDetail, DesktopApprovalRequest } from "../../../shared/types.js";
import { desktopErrorMessage } from "./desktop-error-message.js";
import { translateSentences } from "../i18n/host-sentences.js";
import { translate, translateFormat } from "../i18n/locale.js";
import { announce, shortAnswer } from "../lib/announce.js";
import { presentExperienceImportResult } from "../../../../import/result-presentation.js";

/**
 * Tells a screen reader what happens in a conversation while the user is somewhere else on the
 * page, usually in the message box. Errors are alerts of their own and are not repeated here.
 */
export function useChatAnnouncements(session: {
  running: Ref<boolean>;
  current: Ref<ConversationDetail | undefined>;
  runError: Ref<string | undefined>;
  pendingApproval: Ref<DesktopApprovalRequest | undefined>;
}): void {
  const { current, pendingApproval, runError, running } = session;

  watch(() => pendingApproval.value?.id, (id) => {
    const request = pendingApproval.value;
    if (id && request) {
      announce(translateFormat("需要你确认：{title}", { title: translateSentences(request.title) }));
    }
  });

  // The answer joins the messages at the end of the run, or a moment later.
  let due: { conversation: string | undefined; after: string | undefined } | undefined;
  watch(() => [running.value, current.value?.messages.at(-1)] as const, ([now, last]) => {
    if (now) due ??= { conversation: current.value?.id, after: last?.id };
    if (now || !due || last?.role !== "assistant" || last.id === due.after) return;
    if (due.conversation === current.value?.id && !runError.value && !pendingApproval.value) {
      const run = current.value?.lastRun;
      // An answer the user stopped is not a finished one: say what its card says.
      announce(run?.status === "cancelled"
        ? translateSentences(run.message ?? "本次运行已停止。")
        : `${translate("回答完成。")} ${shortAnswer(translateSentences(last.content))}`.trim());
    }
    due = undefined;
  });

  /** Calls back for an entry that joins the open conversation, not for those it is opened with. */
  function whenAdded<T>(list: () => T[] | undefined, action: (added: T) => void): void {
    watch(() => [current.value?.id, list()?.length ?? 0] as const, ([id, count], [shownId, shownCount]) => {
      const added = list()?.at(-1);
      if (added && id === shownId && count > shownCount) action(added);
    });
  }

  whenAdded(() => current.value?.experienceImportArtifacts, (added) =>
    announce(presentExperienceImportResult(added, translateFormat).title));
  whenAdded(() => current.value?.approvalResults, ({ outcome, text }) =>
    announce(translateSentences(outcome === "failed" ? desktopErrorMessage(text) : text)));
}
