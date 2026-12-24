import { isBoardProvider, isSourceKey } from "../../../../job-search/boards/board-address.js";
import { MAX_FOLLOWED } from "../../../../job-search/followed-companies.js";
import { boundedText, plainRecord, timestampText } from "../../../../privacy/restore-data.js";
import type { FollowedCompanyRecord } from "../../job-search/followed-company-records.js";
import { RestoreSelection, type RestorePart } from "./restore-plan.js";

/** Which companies the user follows. The key becomes part of a web address, so its form is checked. */
export const planFollowedCompanyRestore: RestorePart = async (input) => {
  const { followedCompanies } = input.targets;
  const taken = new Set((await followedCompanies.all()).map(({ id }) => id));
  const selection = new RestoreSelection<FollowedCompanyRecord>("followed_company", MAX_FOLLOWED - taken.size);
  for (const value of input.content.followedCompanies) {
    selection.add(() => {
      const { provider, sourceKey, company, followedAt } = plainRecord(value, "关注的公司");
      if (!isBoardProvider(provider) || typeof sourceKey !== "string" || !isSourceKey(provider, sourceKey)) {
        throw new Error("关注的公司 无效");
      }
      return {
        id: `${provider}/${sourceKey}`, provider, sourceKey,
        company: boundedText(company, "关注的公司", 200), followedAt: timestampText(followedAt),
      };
    }, ({ id }) => taken.has(id));
  }
  return {
    counts: [selection.count()],
    write: async () => { if (selection.added.length) await followedCompanies.addAll(selection.added); },
  };
};
