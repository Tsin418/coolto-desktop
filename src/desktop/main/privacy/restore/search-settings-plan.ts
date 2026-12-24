import { savedSearchState, withSearchSettings, type SearchSettings } from "../../../../job-search/search-state.js";
import { boundedText, plainRecord } from "../../../../privacy/restore-data.js";
import { RestoreSelection, type RestorePart } from "./restore-plan.js";

/** The last search, the filter of the followed companies, the check's switch and the marks on found jobs. */
export const planSearchSettingsRestore: RestorePart = async (input) => {
  const { followedCompanies } = input.targets;
  const here = await followedCompanies.settings();
  const current = JSON.stringify(here);
  const selection = new RestoreSelection<{ id: string; settings: SearchSettings }>("job_search");
  for (const value of input.content.jobSearch) {
    selection.add(() => ({ id: "job_search", settings: checked(value) }), ({ settings }) => {
      const { lastQuery, companyFilter, watch, dismissed, viewed } =
        withSearchSettings({ version: 1, companies: [], ...here }, settings);
      return JSON.stringify({ lastQuery, companyFilter, watch, dismissed, viewed }) === current;
    });
  }
  return {
    counts: [selection.count()],
    write: async () => { for (const { settings } of selection.added) await followedCompanies.addSettings(settings); },
  };
};

/** The same reading as of the app's own file, plus bounds: these words come back into the search fields. */
function checked(value: unknown): SearchSettings {
  const record = plainRecord(value, "找岗位的设置");
  // A backup made before these marks were kept has no `viewed`, and reads as none.
  const { lastQuery, companyFilter, watch, dismissed, viewed } = savedSearchState({ ...record, version: 1, companies: [] });
  for (const words of [lastQuery, companyFilter]) {
    if (words) for (const text of [words.keyword, words.city]) boundedText(text, "搜索条件", 200, false);
  }
  const short = (id: string) => id.length <= 500;
  return { lastQuery, companyFilter, watch, dismissed: dismissed.filter(short), viewed: viewed.filter(short) };
}
