// "with the subject: Name - Data Engineer" gave no subject: the job's own name counted as a sentence.
import assert from "node:assert/strict";
import test from "node:test";

import { readPostingDelivery } from "../src/apply/posting-delivery.js";

/** [line of the posting, subject, file name]; the job is "Data Engineer" or "数据工程师". */
const CASES: ReadonlyArray<readonly [string, string | null, string | null]> = [
  ["Please send your CV to jobs@fieldmoss.io with the subject: Name - Data Engineer.", "Name - Data Engineer", null],
  ["Email subject: Data Engineer - Your Name", "Data Engineer - Your Name", null],
  ["Subject line should be \"Data Engineer_Full Name_University\"", "Data Engineer_Full Name_University", null],
  ["Name your resume Data Engineer - Name.pdf", null, "Data Engineer - Name"],
  ["File name: Name_Data Engineer.pdf", null, "Name_Data Engineer"],
  ["Use the email subject \"[Data Engineer] Your Name\"", "[Data Engineer] Your Name", null],
  ["邮件标题：姓名-学校-数据工程师", "姓名-学校-数据工程师", null],
  ["邮件主题请写：应聘数据工程师+姓名", "应聘数据工程师+姓名", null],
  ["简历命名为：数据工程师-姓名-手机号", null, "数据工程师-姓名-手机号"],
  ["附件名称：姓名_学校_专业", null, "姓名_学校_专业"],
  ["邮件标题和简历附件均命名为：姓名-岗位-到岗时间", "姓名-岗位-到岗时间", "姓名-岗位-到岗时间"],
  ["请以“姓名+岗位+学校”为邮件标题投递", "姓名+岗位+学校", null],
  ["请以“姓名-数据工程师”命名简历", null, "姓名-数据工程师"],
  ["投递时邮件标题注明：【数据工程师】姓名-学历", "【数据工程师】姓名-学历", null],
  ["Please use \"Name - Position\" as the subject line.", "Name - Position", null],
  ["CV file name: Name - Degree - School", null, "Name - Degree - School"],
  // Sentences that only hold one of the words are no rule.
  ["The subject of this role is data engineering for retail partners.", null, null],
  ["Subject: we review applications from every name and background", null, null],
  ["邮件标题不限，我们会认真阅读每一位同学的来信", null, null],
  ["Your name will be kept on file for future openings.", null, null],
];

test("subjects and file names a posting asks for, in Chinese and English", () => {
  const wrong = CASES.flatMap(([line, mailSubject, attachmentName]) => {
    const title = /[a-z]{4}/iu.test(line) ? "Data Engineer (Amsterdam)" : "数据工程师";
    const read = readPostingDelivery(line, "2026-12-25", title);
    return read.mailSubject === mailSubject && read.attachmentName === attachmentName
      ? [] : [{ line, mail: read.mailSubject, file: read.attachmentName }];
  });
  assert.deepEqual(wrong, []);
});
