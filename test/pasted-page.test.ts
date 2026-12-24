import assert from "node:assert/strict";
import test from "node:test";

import { payInPosting } from "../src/apply/posting-delivery.js";
import { seedFromText } from "../src/desktop/renderer/src/paste-job/paste-seed.js";
import { readPastedPage } from "../src/jd/page/pasted-page.js";
import { NOT_JOBS, PASTED_PAGES } from "./support/pasted-pages.js";

const noAddress = async () => null;

for (const page of PASTED_PAGES) {
  test(`${page.site}: the job is taken out of the whole page`, () => {
    const found = readPastedPage(page.text);
    assert.ok(found);
    const { title, company, location } = found;
    assert.deepEqual({ title, company, location, pay: payInPosting(found.rawText) }, page.expected);
    for (const words of page.keeps) assert.ok(found.rawText.includes(words), words);
    for (const words of page.drops) assert.ok(!found.rawText.includes(words), words);
  });
}

test("a job site's layout without a company beside the title still finds the card of the company", () => {
  const found = readPastedPage(["首页", "职位", "公司", "消息", "测试工程师", "15-20K", "成都", "收藏", "立即沟通",
    "职位描述", "工作内容：", "1. 编写测试用例", "任职要求：", "1. 熟悉接口测试", "周先生", "HR",
    "公司基本信息", "青橙软件", "相似职位", "运维工程师", "10-15K"].join("\n"));
  assert.equal(found?.company, "青橙软件");
  assert.equal(found.title, "测试工程师");
  assert.ok(!found.rawText.includes("运维工程师"));
});

test("a name that is not clear stays empty rather than being guessed", () => {
  const found = readPastedPage(["首页", "消息", "登录", "职位描述", "任职要求：", "1. 熟悉接口测试", "2. 会写脚本",
    "相似职位", "运维工程师", "云帆科技"].join("\n"));
  assert.deepEqual([found?.title, found?.company, found?.location], ["", "", ""]);
});

test("a description copied alone is left as it is", () => {
  assert.equal(readPastedPage("岗位职责\n1. 负责前端开发\n任职要求\n1. 熟悉 Vue 和 TypeScript，有两年经验"), undefined);
});

for (const [name, text] of Object.entries(NOT_JOBS)) {
  test(`pasting ${name} opens nothing`, async () => {
    assert.equal(await seedFromText(text, noAddress), undefined);
  });
}

test("a link, several links, a description and a whole page each take their own way", async () => {
  const address = async () => "https://www.zhipin.com/job_detail/8f3a1c2b9d4e5f6a1234.html";
  assert.deepEqual(await seedFromText(" https://jobs.example.com/a/1234 ", address), { rawText: "https://jobs.example.com/a/1234", read: true });
  const links = "https://jobs.example.com/a/1234\nhttps://jobs.example.com/a/1235";
  assert.deepEqual(await seedFromText(links, address), { rawText: links });
  const page = PASTED_PAGES[0]!;
  const seed = await seedFromText(page.text, async () => page.url);
  assert.equal(seed?.fields?.sourceUrl, page.url);
  assert.equal(seed.original, page.text);
  const description = "任职要求\n1. 熟悉 Vue 和 TypeScript，有两年以上前端开发经验\n2. 能独立完成数据看板";
  assert.deepEqual(await seedFromText(description, noAddress), { rawText: description });
  // A clipboard that cannot be asked costs only the address.
  assert.equal((await seedFromText(page.text, async () => { throw new Error("no"); }))?.fields?.sourceUrl, "");
});
