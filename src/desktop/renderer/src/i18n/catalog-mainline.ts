import { firstRunMessages } from "./catalog-first-run.js";
import { findJobsMessages } from "./catalog-find-jobs.js";
import { applyMessages } from "./catalog-apply.js";
import { todayMessages } from "./catalog-today.js";
import { myMaterialsMessages } from "./catalog-my-materials.js";
import { answersMessages } from "./catalog-answers.js";
import { applicationsMessages } from "./catalog-applications.js";
import { noticesMessages } from "./catalog-notices.js";
import { mailboxMessages } from "./catalog-mailbox.js";
import { quickActionsMessages } from "./catalog-quick-actions.js";
import { browserJobsMessages } from "./catalog-browser-jobs.js";
import { intakeMessages } from "./catalog-intake.js";
import { firstMinutesMessages } from "./catalog-first-minutes.js";
import { polishMessages } from "./catalog-polish.js";
import { sheetMessages } from "./catalog-sheet.js";
import { usageMessages } from "./catalog-usage.js";
import { replyMessages } from "./catalog-replies.js";
import { pasteMessages } from "./catalog-paste.js";
import { walkMessages } from "./catalog-walk.js";
import { leftoverMessages } from "./catalog-leftovers.js";
import { postingMessages } from "./catalog-postings.js";
import { rescheduleMessages } from "./catalog-reschedule.js";
import { smallFixesMessages } from "./catalog-small-fixes.js";
import { noticeUndoMessages } from "./catalog-notice-undo.js";
import { truthMessages } from "./catalog-truth.js";
import { secondLookMessages } from "./catalog-second-look.js";
import { sheetOfferMessages } from "./catalog-sheet-offer.js";
import { noticeReadingMessages } from "./catalog-notice-reading.js";
import { applyThroughMessages } from "./catalog-apply-through.js";
import { linkMessages } from "./catalog-links.js";
import { quickFillMessages } from "./catalog-quick-fill.js";

/** The words of the pages along the main line, one file per page. */
export const mainlineMessages: Record<string, string> = {
  ...firstRunMessages,
  ...findJobsMessages,
  ...applyMessages,
  ...todayMessages,
  ...myMaterialsMessages,
  ...answersMessages,
  ...applicationsMessages,
  ...noticesMessages,
  ...mailboxMessages,
  ...quickActionsMessages,
  ...browserJobsMessages,
  ...intakeMessages,
  ...firstMinutesMessages,
  ...polishMessages,
  ...sheetMessages,
  ...usageMessages,
  ...replyMessages,
  ...pasteMessages,
  ...walkMessages,
  ...leftoverMessages,
  ...postingMessages,
  ...rescheduleMessages,
  ...smallFixesMessages,
  ...noticeUndoMessages,
  ...truthMessages,
  ...secondLookMessages,
  ...sheetOfferMessages,
  ...noticeReadingMessages,
  ...applyThroughMessages,
  ...linkMessages,
  ...quickFillMessages,
};
