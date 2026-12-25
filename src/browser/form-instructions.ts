import type { BrowserPageHandoffView } from "../desktop/shared/types/browser.js";
import { plainPageTitle } from "./plain-page-title.js";

/** What the chat is asked for by the buttons of the browser window. `{…}` is filled in by the window. */
export const FORM_INSTRUCTIONS = {
  fill_form: "请帮我填写浏览器里打开的这张申请表：{title}\n{url}\n先看清页面要填什么，再用我的资料、经历和常用问答填写；没有依据的和涉及敏感身份信息的留空，列给我自己填。已经有内容的不要改，和我的资料不一样的列给我。填完这一页让我逐项核对。提交由我自己点。",
  press_next: "这一页我核对完了。请点「下一步」，接着填写下一页，填完让我逐项核对。只剩提交，或者看不出后面还有没有下一页时停下来，由我自己点。\n{url}",
  next_page: "已经到了申请表的下一页：{title}\n{url}\n请接着填写这一页，已经有内容的不要改，填完让我逐项核对。提交由我自己点。",
  pressed: "网页上的「{button}」我已经处理好了：{title}\n{url}\n请重新看一下现在的页面，接着做刚才没做完的，已经有内容的不要改。填了内容就让我逐项核对；提交由我自己点。",
  pressed_unnamed: "网页上标出来的按钮我已经处理好了：{title}\n{url}\n请重新看一下现在的页面，接着做刚才没做完的，已经有内容的不要改。填了内容就让我逐项核对；提交由我自己点。",
  prefilled: "本机已经按我的资料填好 {count} 栏，这些不要重写，只处理还空着的；最后和本机填的一起让我逐项核对。",
  for_job: "投递的是岗位“{job}”。",
  referral_code: "内推码是“{code}”，表里有内推码一栏时填上。",
  referrer: "内推人是“{name}”，表里问到时填上。",
  with_resume: "需要上传简历时，用“{resume}”。",
  any_resume: "需要上传简历时，先告诉我打算用哪一份。",
} as const;

export type FormIntent = "fill_form" | "press_next" | "next_page" | "pressed";

export function isFormIntent(intent: BrowserPageHandoffView["intent"]): intent is FormIntent {
  return intent === "fill_form" || intent === "press_next" || intent === "next_page" || intent === "pressed";
}

export function formInstruction(
  page: BrowserPageHandoffView, intent: FormIntent, title: string,
  format: (text: string, values: Record<string, string>) => string,
): string {
  const { job } = page;
  const button = plainPageTitle(page.button ?? "").slice(0, 40);
  const about = intent !== "fill_form" ? [] : [
    ...(job ? [format(FORM_INSTRUCTIONS.for_job, { job: plainPageTitle([job.title, job.company].filter(Boolean).join(" · ")) })] : []),
    ...(job?.referral?.code ? [format(FORM_INSTRUCTIONS.referral_code, { code: plainPageTitle(job.referral.code) })] : []),
    ...(job?.referral?.contact ? [format(FORM_INSTRUCTIONS.referrer, { name: plainPageTitle(job.referral.contact) })] : []),
    format(job?.resumeTitle ? FORM_INSTRUCTIONS.with_resume : FORM_INSTRUCTIONS.any_resume, { resume: plainPageTitle(job?.resumeTitle ?? "") }),
  ];
  const text = FORM_INSTRUCTIONS[intent === "pressed" && !button ? "pressed_unnamed" : intent];
  const done = page.prefilled ? [format(FORM_INSTRUCTIONS.prefilled, { count: String(page.prefilled) })] : [];
  return [format(text, { title, url: page.url, button }), ...about, ...done].join("\n");
}
