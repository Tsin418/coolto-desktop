/** How an application reached the employer. The words are the source text of the interface. */
export const DELIVERY_METHOD_LABELS = {
  form_fill: "网页表单",
  platform_chat: "平台沟通",
  email_fill: "邮件投递",
  referral: "内推",
  headhunter: "猎头",
  offline: "线下",
  manual: "未注明",
  other: "其他方式",
} as const;

export type ApplicationDeliveryMethod = keyof typeof DELIVERY_METHOD_LABELS;

export const APPLICATION_DELIVERY_METHODS =
  Object.keys(DELIVERY_METHOD_LABELS) as ApplicationDeliveryMethod[];

export function isDeliveryMethod(value: unknown): value is ApplicationDeliveryMethod {
  return typeof value === "string" && Object.hasOwn(DELIVERY_METHOD_LABELS, value);
}
