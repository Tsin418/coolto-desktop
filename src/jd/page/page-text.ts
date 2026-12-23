/** The part of a page that is the posting: from its name to where other jobs or the form begin. */
import type { HtmlPage } from "../../net/html-page.js";
import { hasBullet } from "../posting-lines.js";
import { isPageButton } from "../posting-vocabulary.js";
import { isOtherJobsHeading } from "../several-postings.js";
import { squeeze } from "./page-names.js";

const FORM_FIELD = /first name|last name|full name|resume\s*\/\s*cv|email|phone|姓名|手机号?|上传简历/iu;
const LINES_ABOVE = 3;
const LINES_OF_FORM = 5;

export function postingText(page: HtmlPage): string {
  const lines = page.text.split("\n");
  const names = page.headings.filter((heading) => heading.length <= 120).map(squeeze);
  const at = lines.findIndex((line) => names.some((name) => name && squeeze(line).startsWith(name)));
  // A heading far down is that of a section, and what stands above it belongs to the posting.
  const start = at > 0 && !lines.slice(0, at).some((line) => line.length > 80) ? at : 0;
  const above = lines.slice(Math.max(0, start - LINES_ABOVE), start).filter((line) => !hasBullet(line) && !isPageButton(line));
  const body = lines.slice(start);
  const end = body.findIndex((line, index) => index > 0 && (isOtherJobsHeading(line)
    || (isPageButton(line) && FORM_FIELD.test(body.slice(index + 1, index + LINES_OF_FORM).join("\n")))));
  return [...above, ...(end < 0 ? body : body.slice(0, end))].join("\n").trim();
}
