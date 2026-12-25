/** The part of a page that is the posting: from its name to where other jobs or the form begin. */
import type { HtmlPage } from "../../net/html-page.js";
import { hasBullet } from "../posting-lines.js";
import { headingKind, isPageButton } from "../posting-vocabulary.js";
import { isOtherJobsHeading } from "../several-postings.js";
import { headLayout } from "./head-layouts.js";
import { squeeze } from "./page-names.js";

/** A line that is nothing but the label of a field of a form. A sentence that names a phone is not one. */
const OWN_FIELD = "(?:your |legal )?(?:first|last|full|preferred) name|resume(?:\\s*\\/\\s*cv)?|(?:您的)?姓名|上传(?:您的)?简历";
/** A list of share links has these too, so in a list they are not believed. */
const SHARED_FIELD = "name|(?:your )?e-?mail(?: address)?|(?:mobile )?phone(?: number)?|(?:您的)?(?:手机|联系电话|邮箱)(?:号码?)?";
const AFTER = "(?:\\s*[（(][^()（）]{0,20}[)）])?[\\s*＊✱:：]*";
const FIELD = new RegExp(`^(?:## )?(?:- )?(?:${OWN_FIELD})${AFTER}$|^(?:## )?(?:${SHARED_FIELD})${AFTER}$`, "iu");
const FOOTER = /ICP\s*[备证]|公网安备|版权所有|^copyright ©|^©/iu;
const LINES_ABOVE = 3;
const LINES_OF_FORM = 5;
/** A page names its job in one of its first headings; comparing every line with thousands takes seconds. */
const MAX_NAMES = 20;

export function postingText(page: HtmlPage): string {
  const lines = page.text.split("\n");
  const short = page.headings.filter((heading) => heading.length <= 120).map(squeeze).filter(Boolean);
  const names = [...new Set(short)].slice(0, MAX_NAMES);
  const at = lines.findIndex((line) => {
    const said = squeeze(line);
    return names.some((name) => said.startsWith(name));
  });
  // A heading far down is that of a section, and what stands above it belongs to the posting.
  // Where a layout says for certain which line names the job, the menu stands above it.
  const layout = headLayout(lines);
  const from = layout?.strong ? layout.at : at;
  const start = from > 0 && !lines.slice(0, from).some((line) => line.length > 80 || headingKind(line) === "required") ? from : 0;
  const above = (start === layout?.at ? [] : lines.slice(Math.max(0, start - LINES_ABOVE), start)).filter((line) => !hasBullet(line) && !isPageButton(line));
  const body = lines.slice(start);
  const end = body.findIndex((line, index) => index > 0 && (isOtherJobsHeading(line)
    || (isPageButton(line) && body.slice(index + 1, index + LINES_OF_FORM).some(isFormField))));
  return [...above, ...(end < 0 ? body : body.slice(0, end))].join("\n").trim();
}

/** The text of the job without the footer of the site; names are read before this, footers sign some. */
export function withoutFooter(text: string): string {
  const lines = text.split("\n");
  const end = lines.findIndex((line, index) => index > 3 && line.length <= 200 && FOOTER.test(line));
  return end < 0 ? text : lines.slice(0, end).join("\n").trim();
}

/** Fields set side by side stand in one line. */
function isFormField(line: string): boolean {
  return line.split(/\t| {2,}/u).every((part) => FIELD.test(part.trim()));
}
