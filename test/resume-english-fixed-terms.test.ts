import assert from "node:assert/strict";
import test from "node:test";

import { projectEducationRawText } from "../src/resume/education-details.js";
import { chineseInEnglishResume } from "../src/resume/render/chinese-in-english-resume.js";
import { presentResumeItem } from "../src/resume/render/item-presentation.js";
import type { ResumeSectionItem, ResumeStructure } from "../src/resume/types.js";
import { applyLocalizedPositions } from "../src/tools/agent-orchestrated/create-workspace-structure.js";
import { loadComponent, mountSfc, registerSfc } from "./support/tracker-sfc.js";

registerSfc(["ArtifactPanel"]);
const { setLocale } = await import("../src/desktop/renderer/src/i18n/locale.js");

const item = (value: Partial<ResumeSectionItem>) =>
  ({ id: "i", title: "", organization: null, role: null, location: null, bullets: [], ...value }) as ResumeSectionItem;
const education = (role: string, content: string, language: string) => {
  const shown = presentResumeItem(item({
    title: "Lingnan University", organization: "E-commerce", role, raw_text: projectEducationRawText(content, language),
  }), "education", language);
  return [shown.primary.primary, shown.secondary?.primary];
};

// An English resume of a Chinese profile printed "本科" and "GPA 3.5/4.0 (专业前 20%)".
test("degree levels and rankings follow the language of the resume", () => {
  assert.deepEqual(education("本科", "GPA 3.5/4.0，专业前 20%", "en-US"),
    ["Lingnan University · Undergraduate Program", "E-commerce · GPA 3.5/4.0 (Top 20% in major)"]);
  assert.deepEqual(education("理学硕士", "绩点 3.4/4.0，班级排名 5/112", "en-US"),
    ["Lingnan University · Master of Science", "E-commerce · GPA 3.4/4.0 (Rank 5/112 in class)"]);
  assert.deepEqual(education("本科", "GPA 3.5/4.0，专业前 20%", "zh-CN"),
    ["Lingnan University · 本科", "E-commerce · GPA 3.5/4.0（专业前 20%）"]);
  assert.deepEqual(education("BSc", "Ranked 3/60 in my class", "zh-CN"),
    ["Lingnan University · BSc", "E-commerce · 班级排名 3/60"]);
  assert.deepEqual(education("Ph.D.", "GPA 3.8/4.0, top 5%", "en-US"),
    ["Lingnan University · Ph.D.", "E-commerce · GPA 3.8/4.0 (Top 5%)"]);
});

test("the translated role of a project reaches the page, its name and an entry without a role stay", () => {
  const structure = { language: "en-US", contact: null, sections: [
    { id: "p", type: "project", heading: "PROJECTS", items: [
      item({ id: "a", title: "跨境收款产品上线", role: "项目负责人", source_experience_id: "x" }),
      item({ id: "b", title: "图标集", source_experience_id: "y" }),
    ] },
  ] } as unknown as ResumeStructure;
  applyLocalizedPositions(structure, [
    { experienceId: "x", localizedPosition: "Project Lead" }, { experienceId: "y", localizedPosition: "Author" },
  ]);
  assert.deepEqual(structure.sections[0]!.items.map(({ title, role }) => [title, role]),
    [["跨境收款产品上线", "Project Lead"], ["图标集", null]]);
});

test("names that stay Chinese in an English resume are pointed out, with what to do", async (t) => {
  t.after(() => setLocale("zh-CN"));
  const structure = (language: string) => ({ language,
    contact: { name: "陈思远", location: "Shenzhen" }, sections: [{ id: "w", type: "experience", heading: "WORK EXPERIENCE",
      items: [item({ title: "Operations Manager", organization: "鹏程支付科技有限公司", location: "深圳" })] }] }) as unknown as ResumeStructure;
  assert.deepEqual(chineseInEnglishResume(structure("en-US")), ["陈思远", "鹏程支付科技有限公司", "深圳"]);
  assert.deepEqual(chineseInEnglishResume(structure("zh-CN")), []);
  const notice = async (language: string) => {
    const { root, unmount } = mountSfc(await loadComponent("ArtifactPanel"), { localSaveState: "idle", lineSpacingPercent: 100,
      draft: { artifactId: "a", revision: 1, title: "t", workspaceStatus: "ready_for_approval", checkpoints: [], cloudState: "local_only",
        structure: structure(language), compileResult: { pageCount: 1, usageRatio: 0.95, violations: [] },
        generationReadiness: { ready: true, blockers: [], warnings: [] }, quality: {}, pendingChange: null } });
    const text = root.text;
    unmount();
    return text;
  };
  setLocale("zh-CN");
  assert.match(await notice("en-US"), /还有 3 处中文，例如“陈思远”.*个人资料和经历库/u);
  assert.doesNotMatch(await notice("zh-CN"), /处中文/u);
  setLocale("en-US");
  assert.match(await notice("en-US"), /still contains Chinese \(places: 3\)/u);
});
