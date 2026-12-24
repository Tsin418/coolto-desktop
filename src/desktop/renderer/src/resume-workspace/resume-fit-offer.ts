import type { ResumeDraftDetail } from "../../../shared/types.js";
import { isEnlargedResumeLayout, printsOnOnePage } from "../../../../resume/layout-text-size.js";

export interface ResumeFitOffer {
  text: string;
  /** Share of the page the content takes at the default size. */
  percent: number;
  action: "fit" | "reset";
  /** Says no more than how full the page is, which the note of a usable resume says as well. */
  plain?: boolean;
}

/** What the layout can do about a page that is not full; never that the content became enough. */
export function resumeFitOffer(
  draft: Pick<ResumeDraftDetail, "structure" | "compileResult" | "pendingChange">,
): ResumeFitOffer | undefined {
  const { compileResult } = draft;
  if (draft.pendingChange || !compileResult.bullets.length) return undefined;
  const enlarged = isEnlargedResumeLayout(draft.structure);
  const percent = Math.round(compileResult.usageRatio * 100);
  if (enlarged && !printsOnOnePage(compileResult)) {
    return { percent, action: "fit", text: "放大后的版面放不下现在的内容，可以重新适应页面。" };
  }
  if (!compileResult.violations.some(({ code }) => code === "page_underfilled")) return undefined;
  return enlarged
    ? { percent, action: "reset",
      text: "内容仍偏少，只是调整了版面：按默认字号约占一页的 {percent}%。补充真实经历后，简历会更有说服力。" }
    : { percent, action: "fit", plain: true,
      text: "内容约占一页的 {percent}%。最好补充真实经历；也可以放大字号和间距，让版面更匀称。" };
}
