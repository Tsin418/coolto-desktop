import type { ReadOnlyWebmailClickTarget } from "../../../browser/webmail-readonly-policy.js";

/** Where on the page a button stands. */
export type ButtonPlace = "top" | "middle" | "bottom" | "window";

/** What the page asks around a button, and what its "next" turns. Read from the page. */
export interface QuestionsAround {
  /** Questions in view: answered by typing or a file, and by choosing. Search boxes do not count. */
  typed: number;
  chosen: number;
  /** Something the assistant filled in on this page is not there any more. */
  gone: boolean;
  /** The assistant filled in another page of this site in this tab: the form may end on a page without questions. */
  afterForm?: boolean;
  /** `rows`: a list that could also be a part of a form. `options`: things to choose from without a field. */
  turns: "list" | "rows" | "options" | "calendar" | "pictures" | "guide" | "";
}

/** type 为规范化后的 .type；typeAttribute 为页面声明的原始 type（旧调用方可不提供）。 */
export type ClickTargetHint = ReadOnlyWebmailClickTarget & {
  typeAttribute?: string | null;
  /** What tells whether the page put something else in its place since. */
  seen?: string;
  /** It stands among the answers of a question. */
  isAnswer?: boolean;
  /** Fields of the page whose text is not the one the page came with. */
  editedFields?: number;
  /** Its other names: a tooltip, a label elsewhere, text drawn by a style, the attributes of its component. */
  says?: string[];
  /** Class and file names of the icon, only when the button shows no words. */
  icon?: string;
  /** It opens a list to choose from, so its words are the name of a field: "应聘渠道". */
  opensList?: boolean;
  /** It shows a canvas and no words: only a person sees what it says. */
  painted?: boolean;
  /** The code written on the element itself: its "onclick", or an address that is code. */
  code?: string;
  /** Points of the one drawing on it, under the same condition. */
  drawing?: Array<[number, number]>;
  /** The words of the small window it stands in. */
  question?: string;
  /** The question on the page itself that its "Yes" would answer. */
  asks?: string;
  /** What the page shows about its steps, and says beside the button. */
  steps?: string[] | undefined;
  beside?: string | undefined;
  /** What the page asks around the button. Missing when it could not be read. */
  around?: QuestionsAround | null | undefined;
  place?: ButtonPlace | undefined;
  /** A link that opens another page. */
  leaves?: boolean;
  /** Buttons and links around it, or behind its label, that the same click sets off. */
  reaches?: ClickTargetHint[];
};
