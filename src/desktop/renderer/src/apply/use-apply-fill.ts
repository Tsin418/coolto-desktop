/** "Fill in this form" from the panel: the page opens and the chat takes it from there. */
import { ref } from "vue";

import type { BrowserFillStart } from "@desktop/types";
import { translate } from "../i18n/locale";
import { desktopApi } from "../lib/desktop-api";
import { aiReady } from "../settings/ai-ready";

const LEFT: Record<Exclude<BrowserFillStart, "filling">, string> = {
  no_form: "这一页还没有申请表。在网页上点申请进到表单后会自动开始填，不用回到这里。",
  embedded: "这张表嵌在别的网站里。在浏览器里点「打开这张表」，打开后会自动开始填。",
  busy: "助手正在浏览器里做别的任务，等它结束再点一次。",
};

const UNSURE = "浏览器里这张申请表拿不准是不是这个岗位的。是的话，点浏览器上方的「帮我填这张表」；不是的话，点这里的「打开申请页面」。";

export function useApplyFill(input: {
  openPage(): Promise<void>;
  say(message: string): void;
  filling?(): void;
  job?(): { jdId: string; url: string } | undefined;
}) {
  /** No model is connected, so nothing can fill the form; said in place of starting. */
  const noModel = ref(false);
  async function fill(): Promise<boolean> {
    noModel.value = !await aiReady(desktopApi);
    if (noModel.value) return false;
    const job = input.job?.();
    // A form the user has already got to is used; the job page is not opened beside it.
    const shown = job ? await desktopApi.browser.showFormTab(job) : "none";
    if (shown === "unsure") {
      input.say(translate(UNSURE));
      return true;
    }
    if (shown === "none") {
      await input.openPage();
      input.say(translate("岗位页已打开，正在找申请表。"));
    }
    const started = await desktopApi.browser.fillOpenForm(job?.jdId);
    if (started === "filling") input.filling?.();
    else input.say(translate(LEFT[started]));
    return true;
  }
  return { fill, noModel };
}
