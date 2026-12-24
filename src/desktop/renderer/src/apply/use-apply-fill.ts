/** "Fill in this form" from the panel: the page opens and the chat takes it from there. */
import { ref } from "vue";

import type { BrowserFillStart } from "@desktop/types";
import { translate } from "../i18n/locale";
import { desktopApi } from "../lib/desktop-api";
import { aiReady } from "../settings/ai-ready";

const LEFT: Record<Exclude<BrowserFillStart, "filling">, string> = {
  no_form: "打开了，这一页还没看到申请表。进到申请表后，点浏览器上方的「帮我填这张表」。",
  embedded: "这张表嵌在别的网站里。在浏览器里点「打开这张表」，再点「帮我填这张表」。",
  busy: "助手正在浏览器里做别的任务，等它结束再点一次。",
};

export function useApplyFill(input: { openPage(): Promise<void>; say(message: string): void; filling?(): void }) {
  /** No model is connected, so nothing can fill the form; said in place of starting. */
  const noModel = ref(false);
  async function fill(): Promise<boolean> {
    noModel.value = !await aiReady(desktopApi);
    if (noModel.value) return false;
    await input.openPage();
    input.say(translate("已打开申请页面，看到申请表就开始填。"));
    const started = await desktopApi.browser.fillOpenForm();
    if (started === "filling") input.filling?.();
    else input.say(translate(LEFT[started]));
    return true;
  }
  return { fill, noModel };
}
