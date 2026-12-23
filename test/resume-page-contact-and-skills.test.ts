import assert from "node:assert/strict";
import test from "node:test";

import { normalizeResumeContact } from "../src/resume/contracts/profile-contact.js";
import { presentResumeItem, presentResumeItemPieces } from "../src/resume/render/item-presentation.js";
import type { ResumeSectionItem } from "../src/resume/types.js";
import { resumeContact } from "../src/resume/workspace/candidate-skeleton.js";

const profile = {
  fullName: "欧阳𠮷·阿卜杜热依木江", phone: "１３８００００９９９９", contactEmail: "ouyang．ji＠example.com",
  location: "伊宁市（新疆）", linkedinUrl: null, githubUrl: null, personalWebsite: null,
};

// Typed with a Chinese keyboard, the number was printed in full-width digits: neither a dialler nor
// an applicant tracking system reads those as a phone number.
test("phone and e-mail are written in ordinary digits and letters, names and places stay as typed", () => {
  const saved = normalizeResumeContact(profile);
  assert.equal(saved.phone, "13800009999");
  assert.equal(saved.contactEmail, "ouyang.ji@example.com");
  assert.equal(saved.fullName, profile.fullName);
  assert.equal(saved.location, "伊宁市（新疆）");
  // A profile saved before this rule reaches the page the same way.
  const printed = resumeContact(profile as never)!;
  assert.deepEqual([printed.phone, printed.email, printed.name], ["13800009999", "ouyang.ji@example.com", profile.fullName]);
  assert.equal(resumeContact({ ...profile, phone: null } as never)!.phone, null);
});

// "2018-05-14 – 至今" stood above "2013-07 – 2018-04-30" and "2010-09 – 2013-06" on one page.
test("all dates on the page have the same precision", () => {
  const dates = (start: string | null, end: string | null) => presentResumeItem(
    { title: "律师", organization: "某律师事务所", start_date: start, end_date: end, bullets: [] } as unknown as ResumeSectionItem,
    "experience", "zh-CN").primary.side;
  assert.equal(dates("2018-05-14", "至今"), "2018-05 – 至今");
  assert.equal(dates("2013-07", "2018-04-30"), "2013-07 – 2018-04");
  assert.equal(dates("2024-03-01", "2024-03-20"), "2024-03");
  assert.equal(dates(null, "2024-03"), "2024-03");
  assert.equal(dates("Sep 2023", "Jun 2025"), "Sep 2023 – Jun 2025");
});

test("the skills line does not repeat the heading above it", () => {
  const skills = (title: string) => ({ title, organization: null, role: null, location: null, bullets: [] }) as unknown as ResumeSectionItem;
  assert.equal(presentResumeItem(skills("专业技能：SQL、Excel"), "skills", "zh-CN").primary.primary, "SQL、Excel");
  assert.equal(presentResumeItem(skills("Skills: Rosetta, Python"), "skills").primary.primary, "Rosetta, Python");
  assert.deepEqual(presentResumeItemPieces(skills("专业技能：SQL、Excel"), "skills", "zh-CN"), ["SQL、Excel"]);
  assert.equal(presentResumeItem(skills("语言能力"), "skills").primary.primary, "语言能力");
  assert.equal(presentResumeItem(skills("专业技能："), "skills").primary.primary, "专业技能：");
  assert.equal(presentResumeItem(skills("Skills: a workshop"), "project").primary.primary, "Skills: a workshop");
});
