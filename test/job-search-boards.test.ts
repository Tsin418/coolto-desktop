import assert from "node:assert/strict";
import test from "node:test";

import { boardAddress, boardInPage, isSourceKey, type BoardProvider } from "../src/job-search/boards/board-address.js";
import { CompanyBoards } from "../src/job-search/board-reader.js";
import { JOB_BOARDS } from "../src/job-search/boards/index.js";
import { KNOWN_COMPANIES } from "../src/job-search/company-list.js";
import { fakeJobSites, fixture } from "./support/job-source-fixtures.js";

const NOBODY = { keyword: "", city: "" };

async function read(provider: BoardProvider, key: string, replies: Parameters<typeof fakeJobSites>[0], query = NOBODY) {
  const board = JOB_BOARDS[provider];
  const sites = fakeJobSites(replies);
  const reader = sites.fetcher.reader(board.hosts(key));
  return { board, sites, reader, page: await board.read(key, query, reader) };
}

test("a careers address names the system and the company, with or without a job behind it", () => {
  for (const [address, provider, key] of [
    ["https://boards.greenhouse.io/Acme", "greenhouse", "acme"],
    ["job-boards.greenhouse.io/acme/jobs/4012345?gh_src=x", "greenhouse", "acme"],
    ["https://job-boards.eu.greenhouse.io/acme", "greenhouse", "acme"],
    ["https://boards.greenhouse.io/embed/job_board?for=acme", "greenhouse", "acme"],
    ["https://boards-api.greenhouse.io/v1/boards/acme/jobs", "greenhouse", "acme"],
    ["https://jobs.lever.co/acme-labs/0f1c", "lever", "acme-labs"],
    ["https://jobs.ashbyhq.com/Acme%20Labs", "ashby", "Acme Labs"],
    ["https://jobs.ashbyhq.com/notion/939da8ac", "ashby", "notion"],
    ["https://jobs.smartrecruiters.com/BoschGroup/744000168856449-engineer", "smartrecruiters", "BoschGroup"],
    ["https://nvidia.wd5.myworkdayjobs.com/en-US/NVIDIAExternalCareerSite/job/China-Shanghai/X_JR1", "workday", "nvidia/wd5/NVIDIAExternalCareerSite"],
    ["https://apply.workable.com/huggingface/j/81B46579FE/", "workable", "huggingface"],
    ["https://channable.recruitee.com/o/some-job", "recruitee", "channable"],
    ["https://personio.jobs.personio.de/job/2919702?language=en", "personio", "personio"],
    ["https://acme.teamtailor.com/jobs", "teamtailor", "acme.teamtailor.com"],
    ["https://app.mokahr.com/social-recruitment/moka/40#/jobs", "moka", "social/moka/40"],
    ["https://app.mokahr.com/campus-recruitment/acme/123", "moka", "campus/acme/123"],
  ] as const) {
    assert.deepEqual(boardAddress(address), { provider, sourceKey: key }, address);
  }
});

test("other sites, look-alike hosts and keys that would leave their address are refused", () => {
  for (const address of ["", "https://www.linkedin.com/company/acme", "https://boards.greenhouse.io/", "两个 词",
    "https://boards.greenhouse.io.evil.test/acme", "https://evil.test/jobs.lever.co/acme", "https://apply.workable.com/j/81B46579FE"]) {
    assert.equal(boardAddress(address), undefined, address);
  }
  assert.ok(isSourceKey("workday", "nvidia/wd5/Site"));
  for (const [provider, key] of [["greenhouse", "../x"], ["lever", "a/b"], ["workday", "nvidia/evil/Site"], ["teamtailor", "localhost"],
    ["recruitee", "evil.test/x"], ["moka", "admin/moka/40"], ["ashby", ""]] as const) {
    assert.equal(isSourceKey(provider, key), false, `${provider} ${key}`);
  }
});

test("the system is found in the page of a company that embeds it", () => {
  assert.deepEqual(boardInPage('<script src="https://boards.greenhouse.io/embed/job_board/js?for=acme"></script>'), { provider: "greenhouse", sourceKey: "acme" });
  assert.deepEqual(boardInPage('{"url":"https:\\/\\/jobs.lever.co\\/acme\\/0f1c"}'), { provider: "lever", sourceKey: "acme" });
  assert.equal(boardInPage('<a href="https://www.greenhouse.io/">Powered by Greenhouse</a>'), undefined);
});

test("every board turns its own answer into jobs with a name, a place, a safe address and a text", async () => {
  for (const [provider, key, name, company, count] of [
    ["ashby", "notion", "ashby.json", null, 2],
    ["workable", "huggingface", "workable-company.json", "Hugging Face", 2],
    ["recruitee", "channable", "recruitee.json", "Channable", 2],
    ["teamtailor", "career.teamtailor.com", "teamtailor.json", "Teamtailor", 2],
    ["moka", "social/moka/40", "moka.json", null, 2],
    ["personio", "personio", "personio.xml", null, 2],
  ] as const) {
    const { page } = await read(provider, key, [["", fixture(name)]]);
    assert.equal(page.company, company, provider);
    assert.equal(page.jobs.length, count, `${provider}: a job that is not listed stays out`);
    for (const job of page.jobs) {
      assert.ok(job.title && job.company && job.location && job.updatedAt, `${provider} ${JSON.stringify(job).slice(0, 200)}`);
      assert.match(job.url, /^https:\/\//u);
      assert.equal(job.source, `${provider}/${key}`);
      assert.ok(job.text.length > 40 && !/<\/?(?:p|li|strong)\b/u.test(job.text), provider);
    }
  }
});

test("SmartRecruiters is asked for the region and the words, and reads the text when a job is opened", async () => {
  const { page, sites, board, reader } = await read("smartrecruiters", "BoschGroup",
    [["/postings/744000168856449", fixture("smartrecruiters-detail.json")], ["/postings?", fixture("smartrecruiters-list.json")]],
    { keyword: "产品经理", city: "杭州" });
  const { searchParams } = sites.asked[0]!.url;
  assert.deepEqual([searchParams.get("q"), searchParams.get("country")], ["product manager", "cn"]);
  assert.ok(page.partial, "jobs that were not asked for are not gone");
  assert.equal(page.company, "Bosch Group");
  const detail = await board.detail!(page.jobs[0]!, "BoschGroup", reader);
  assert.match(detail.text, /^Job Description\n[\s\S]+Qualifications\n/u);
});

test("Workday is searched with a POST and opened with a GET", async () => {
  const { page, sites, board, reader } = await read("workday", "nvidia/wd5/NVIDIAExternalCareerSite",
    [["/job/", fixture("workday-detail.json")], ["/jobs", fixture("workday-list.json")]], { keyword: "机器人", city: "上海" });
  assert.equal(sites.asked[0]!.init.method, "POST");
  assert.deepEqual(JSON.parse(String(sites.asked[0]!.init.body)), { appliedFacets: {}, limit: 20, offset: 0, searchText: "机器人 Shanghai" });
  assert.equal(page.total, 195);
  const [job] = page.jobs;
  assert.match(job!.url, /^https:\/\/nvidia\.wd5\.myworkdayjobs\.com\/NVIDIAExternalCareerSite\/job\//u);
  assert.equal(job!.updatedAt, null, "\"30+ days ago\" is no date");
  const detail = await board.detail!(job!, "nvidia/wd5/NVIDIAExternalCareerSite", reader);
  assert.equal(sites.asked.at(-1)!.init.method, "GET");
  assert.ok(detail.complete && detail.text.length > 40);
});

test("a company that does not let others read its Moka page is reported as such", async () => {
  await assert.rejects(read("moka", "social/acme/1", [["", 403]]), /没有开放读取/u);
  await assert.rejects(read("greenhouse", "nobody", []), /没有找到公开的招聘页/u);
});

test("each built-in company has an address that leads back to it", () => {
  for (const { name, provider, sourceKey } of KNOWN_COMPANIES) {
    assert.deepEqual(boardAddress(JOB_BOARDS[provider].pageUrl(sourceKey)), { provider, sourceKey }, name);
  }
});

test("the name of a known company is enough; another name says what to paste", async () => {
  const boards = new CompanyBoards(fakeJobSites([]).fetcher, async () => assert.fail("no page is asked for a name"));
  assert.deepEqual(await boards.locate("bosch"), await boards.locate("博世 Bosch"));
  assert.equal((await boards.locate("Riot Games")).sourceKey, "riotgames");
  await assert.rejects(boards.locate("字节跳动"), { message: "请粘贴招聘页的网址，只写公司名找不到" });
});
