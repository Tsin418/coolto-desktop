import assert from "node:assert/strict";
import test from "node:test";

import { emailsInPosting } from "../src/apply/posting-delivery.js";
import { splitPostings } from "../src/jd/several-postings.js";

const head = "公司名称：云杉仓配科技\n工作地点：深圳\n\n";
const jobs = "一、后端开发工程师\n任职要求：\n1、熟悉 Go 和 MySQL\n\n二、测试工程师\n任职要求：\n1、熟悉接口测试\n\n三、运维工程师\n任职要求：\n1、熟悉 Linux\n";
const how = "简历请发送至 hr@yunshan.example，邮件标题：姓名-应聘岗位-手机号。";

test("how to apply, written once under the last job, goes with every job of the post", () => {
  for (const gap of ["\n", ""]) {
    const parts = splitPostings(`${head}${jobs}${gap}${how}`);
    assert.deepEqual(parts.map((part) => emailsInPosting(part.text)), Array(3).fill(["hr@yunshan.example"]));
    assert.equal(parts.at(-1)!.text.split(how).length, 2, "said once in the job it stands under");
    assert.ok(parts.every((part) => part.text.includes("邮件标题：姓名-应聘岗位-手机号")));
  }
});

test("jobs that each say where to send keep to their own address", () => {
  const parts = splitPostings(`${head}${jobs.replace("MySQL\n", "MySQL\n简历发送至 a@yunshan.example\n")}${how}`);
  assert.deepEqual(emailsInPosting(parts[1]!.text), []);
  assert.deepEqual(emailsInPosting(parts[0]!.text), ["a@yunshan.example"]);
});
