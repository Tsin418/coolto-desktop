import type { WebContents } from "electron";

import { sendsWhenAnswered } from "../../../browser/field-remark.js";
import { privateNumberIn } from "../../../browser/private-number.js";
import { personalFactIn } from "../../../browser/stated-facts.js";
import { isUserOnlyField, type PageFieldDescriptor } from "../../../browser/user-only-field-policy.js";
import { buildFieldDescriptorScript } from "./browser-field-descriptor-script.js";
import { runPageScript } from "./browser-page-script.js";

export { buildFieldDescriptorScript } from "./browser-field-descriptor-script.js";

const USER_ONLY_FIELD_MESSAGE =
  "sensitive_field：出生日期、证件号码、性别、民族/种族、残障、薪资历史和验证码等字段只能由用户本人填写，" +
  "同意条款、声明、签名和人机验证也只能由用户本人完成，Agent 不能填写、选择或点击。请告诉用户在浏览器中处理这一项，再继续其余内容。";

/** Refuses to touch a field that only the user may answer; runs before every field write. */
export async function assertNotUserOnlyField(
  contents: WebContents,
  fillId: string,
): Promise<void> {
  const field = await runPageScript<PageFieldDescriptor | null>(
    contents, buildFieldDescriptorScript(fillId),
  );
  if (field && isUserOnlyField(field)) throw new Error(USER_ONLY_FIELD_MESSAGE);
  if (field) assertNotSentByAnswering([field.remark, field.notices].join("\n"));
}

/** Some pages send the application as soon as a field is answered, and say so. */
function assertNotSentByAnswering(said: string): void {
  const sends = sendsWhenAnswered(said);
  if (!sends) return;
  throw new Error(`answer_sends：网页写着「${sends}」（页面数据），一填就会直接送出申请，没有填写。请告诉用户这一项由用户自己填`);
}

/** The same for a file: `label` is what the page calls the field. */
export async function assertUploadSendsNothing(contents: WebContents, fillId: string, label: string): Promise<void> {
  const field = await runPageScript<PageFieldDescriptor | null>(contents, buildFieldDescriptorScript(fillId)).catch(() => null);
  assertNotSentByAnswering([label, field?.remark, field?.notices].join("\n"));
}

/** What only the user tells does not belong into any field, whatever the field is called. */
export function assertNothingPrivate(value: string): void {
  const kind = privateNumberIn(value);
  if (kind) throw new Error(`sensitive_value：要写的内容里有${kind}，只能由用户本人填写，没有填写。请告诉用户自己处理这一项`);
  const fact = personalFactIn(value);
  if (fact) throw new Error(`sensitive_value：要写的内容里有「${fact}」，这类个人信息只能由用户本人填写，没有填写。请去掉这一句再填，并告诉用户`);
}

/**
 * The same check for the field the next key press would reach. `types`: outside a text field a
 * letter is a shortcut of the page, and shortcuts archive, delete or send.
 */
export async function assertFocusNotUserOnlyField(contents: WebContents, types = false): Promise<void> {
  const field = await runPageScript<PageFieldDescriptor & { editable?: boolean } | null>(
    contents, buildFieldDescriptorScript(null),
  );
  if (field && isUserOnlyField(field)) throw new Error(USER_ONLY_FIELD_MESSAGE);
  if (types && !field?.editable) throw new Error("当前焦点不是可以打字的字段；字母键在这里是网页的快捷键，Agent 不能按");
}
