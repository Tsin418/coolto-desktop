import { askAboutKeptText } from "../app/open-forms.js";
import { translate } from "../i18n/locale.js";

/**
 * What was typed in the apply panel and is not saved yet, or could not be. It outlives the panel: the
 * next time the job is opened it is there again, and until then quitting asks about it.
 */
export const unsavedApplyWork = new Map<string, unknown>();
askAboutKeptText(() => unsavedApplyWork.size > 0 ? translate("去投递") : undefined);
