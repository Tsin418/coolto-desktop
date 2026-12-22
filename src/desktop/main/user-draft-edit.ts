import type { UserDraftEdit } from "../../resume/workspace/user-directed-edit.js";
import { hasNoMoreResumeMaterialIntent } from "./no-material-intent.js";

/** The user's current message; `draftEdit` is set while it refers to a local draft. */
export interface CurrentUserMessage {
  timestamp: number | undefined;
  text?: string;
  draftEdit?: "requested" | "applied" | undefined;
}

/** The change the user asked for in this message is in the draft. */
export const userChangeDone = (message: CurrentUserMessage): boolean => message.draftEdit === "applied";

const EDIT_WORDS = /改|换成|删|去掉|缩短|精简|润色|\b(?:change|edit|remove|delete|shorten|rewrite|replace)\b/iu;

export function userDraftEdit(message: CurrentUserMessage): UserDraftEdit {
  return {
    // "Nothing more to add" ends the writing instead, unless the message also names a change.
    requested: () => Boolean(message.draftEdit) &&
      (EDIT_WORDS.test(message.text ?? "") || !hasNoMoreResumeMaterialIntent(message.text)),
    applied: () => { message.draftEdit = "applied"; },
  };
}
