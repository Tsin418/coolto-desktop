import { DIAL_ONLY, isEmptyField, writeOf, type Column, type KnownWrite } from "./known-field-writes.js";

/** Written with its own 1 in front: the same digits would also be a Chinese mobile number. */
const NORTH_AMERICAN = /^1[\s.-]*[(（]?\d{3}[)）]?[\s.-]+\d{3}[\s.-]+\d{4}$/u;

/** The number and, where the page asks for it in a box of its own, the country code. */
export function phoneWrites(columns: readonly Column[], known: string | undefined): KnownWrite[] {
  const phone = known?.trim();
  if (!phone) return [];
  const asked = columns.filter(({ key }) => key === "phone" || key === "dialCode");
  // Of several phone boxes, one that shows only a code is the box of the code.
  const isCode = ({ key, field }: Column): boolean => key === "dialCode" || DIAL_ONLY.test(field.currentValue?.trim() ?? "") &&
    (asked.length > 1 || field.elementType !== "input" || field.role === "combobox");
  const codes = asked.filter(isCode);
  const numbers = asked.filter((column) => !isCode(column));
  if (numbers.length !== 1 || codes.length > 1) return [];
  // An empty box for an area code belongs to a landline, or to a number written in parts.
  const area = codes.find(({ name, field }) => /^(?:区号|电话区号|area code)$/u.test(name) && field.elementType === "input" && !field.role && !field.readOnly && isEmptyField(field));
  if (area && !/手机|mobile/u.test(numbers[0]!.name)) return [];
  const bare = phone.replace(/[\s()（）-]/gu, "");
  const national = NORTH_AMERICAN.test(phone) ? undefined : /^(?:\+86)?(1[3-9]\d{9})$/u.exec(bare)?.[1];
  const writes: KnownWrite[] = [];
  const [code, number] = [area ? undefined : codes[0]?.field, numbers[0]!.field];
  const held = number.currentValue?.trim() ?? "";
  // A code the site put there alone leaves the box as good as empty.
  const isOpen = isEmptyField(number) || DIAL_ONLY.test(held);
  // "07700 900123" is a number of the country whose code the box beside it shows, or of another one.
  if (code && !national && !isEmptyField(code) && !phone.startsWith("+")) return [];
  let value = phone;
  if (code && national) {
    const shown = isEmptyField(code) ? "" : code.currentValue!.trim();
    if (!shown) {
      const write = writeOf(code, "+86", ["+86", "China +86", "China", "中国 +86", "中国大陆 +86", "中国"]);
      if (write) writes.push(write);
      // Without its code in the box the number says it itself.
      value = write ? national : `+86 ${national}`;
    } else value = /\+86\b/u.test(shown) ? national : `+86 ${national}`;
  } else if (national && DIAL_ONLY.test(held)) value = `+86 ${national}`;
  const write = isOpen ? writeOf(number, value, [value]) : undefined;
  if (write) writes.push(write);
  return writes;
}
