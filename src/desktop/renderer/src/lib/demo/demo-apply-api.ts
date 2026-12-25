import { emptyApplyDraft } from "../../../../../apply/apply-types";
import type { DesktopApi } from "@desktop/types";

const readOnly = async (): Promise<never> => { throw new Error("Demo 不能投递"); };
const words = (subject: string, body: string) => ({ subject, body });

export function createDemoApplyApi(): DesktopApi["apply"] {
  return {
    get: async (jdId) => ({
      draft: emptyApplyDraft(jdId), attachmentName: "林溪-产品经理", emails: [],
      templates: {
        web: words("", "您好：\n\n我是林溪，申请贵司的产品经理。"), chat: words("", "您好，我是林溪，对贵司的产品经理很感兴趣。"),
        email: words("应聘产品经理-林溪", "您好：\n\n我是林溪，应聘贵司的产品经理。简历请见附件。"),
        referral: words("", "你好，我想申请贵司的产品经理，想请你帮忙内推。"), offline: words("", "您好，我是林溪，想应聘产品经理。"),
      },
    }),
    saveMessage: async () => undefined, saveChoice: async () => undefined, copyExport: async () => undefined, cancelWrite: async () => undefined,
    saveDelivery: readOnly, saveLink: readOnly, write: readOnly, exportResume: readOnly, showExport: readOnly, openMail: readOnly, openReplyMail: readOnly,
  };
}
