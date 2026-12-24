import type { ActionExecutor } from "../approvals/executor-registry.js";
import { readResumeUploadPayload, type ChosenResumeSources } from "./resume-upload-approval.js";
import type { BrowserAccessOwner, BrowserPageOperator } from "./types.js";

/** Runs only after the user accepted the card that named the file and the site. */
export function createResumeUploadExecutor(
  operator: BrowserPageOperator,
  sources: ChosenResumeSources,
  owner?: BrowserAccessOwner,
): ActionExecutor {
  return {
    execute: async (context) => {
      const payload = readResumeUploadPayload(context.payload);
      const source = sources[payload.kind];
      if (!source) throw new Error("找不到这份简历");
      const current = await source.describe(payload.id);
      // The name on the card is the name the site gets; the hash covers only the content.
      if (current.hash !== payload.hash || current.filename !== payload.filename) {
        throw new Error("这份简历在确认前已被修改，没有上传；请重新发起上传");
      }
      const path = await source.stage(payload.id, current);
      // From here to the upload nothing yields before the page is checked and access is bound.
      const target = operator.activeWriteTarget?.() ?? null;
      if (target?.tabId !== payload.tabId || target.origin !== payload.origin) {
        throw new Error(`当前网页已不是 ${payload.origin}，没有上传；请切回原页面后重新发起上传`);
      }
      // Access of another chat is not moved by this card; its unreviewed writes are not thrown away.
      if (owner && !owner.holds() && operator.isWriteAccessGranted() && !operator.checkWriteAccess().ok) {
        if (operator.getFillLog().length > 0) {
          throw new Error("另一个对话在网页上填写的内容还没有审核，没有上传；请先处理完再试");
        }
        operator.revokeWriteAccess("other_conversation");
      }
      // The write access may have run out while the card waited; this card names the page itself.
      const opened = !operator.checkWriteAccess().ok && !operator.isReviewing();
      // Access that is still valid for another tab was allowed by the user, and only moves.
      const lent = opened && !operator.isWriteAccessGranted();
      // What was filled in before the card and not checked yet stays on the list for the user.
      const unchecked = lent && operator.getFillLog?.().length > 0;
      if (opened) operator.grantWriteAccess(`上传《${payload.filename}》`);
      const outcome = await operator.uploadFile(payload.fillId, [path]).finally(() => {
        // The card allowed one file, not to go on writing.
        if (unchecked && operator.endWriteAccess) operator.endWriteAccess();
        else if (lent) operator.revokeWriteAccess("single-upload-done");
      });
      if (outcome.cancelled) throw new Error("没有上传这份简历");
      return {
        summary: outcome.stopped
          ? `已把《${payload.filename}》放进「${payload.fieldLabel}」。网页接着想直接送出申请，已经拦下。请核对后自己提交。`
          : `已把《${payload.filename}》放进「${payload.fieldLabel}」`,
        details: { filename: payload.filename, fieldLabel: payload.fieldLabel, origin: payload.origin },
      };
    },
    reject: () => undefined,
  };
}
