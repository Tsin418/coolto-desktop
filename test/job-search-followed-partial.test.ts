import assert from "node:assert/strict";
import test from "node:test";

import { apartFromPartial } from "../src/desktop/renderer/src/find-jobs/job-list-filter.js";
import type { FoundJobView } from "../src/desktop/shared/types.js";
import { COMPANY_SITE } from "../src/job-search/types.js";

const job = (id: string, sourceName: string, match: FoundJobView["match"], alsoOn: string[] = []) =>
  ({ id, sourceName, match, alsoOn }) as FoundJobView;

test("of followed companies only jobs that meet the whole keyword are listed; the rest are set apart", () => {
  const { listed, partial } = apartFromPartial([
    job("whole", COMPANY_SITE, "title"), job("designer", COMPANY_SITE, "partly"), job("mention", COMPANY_SITE, "text"),
    job("public", "公开来源", "partly"), job("both", COMPANY_SITE, "partly", ["公开来源"]),
  ]);
  assert.deepEqual(listed.map(({ id }) => id), ["whole", "public", "both"]);
  assert.deepEqual(partial.map(({ id }) => id), ["designer", "mention"]);
});
