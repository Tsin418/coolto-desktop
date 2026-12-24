/** What a form asks about the user, taken from the profile and the experiences. */
import type { ExperienceSummary, UserProfile } from "../api/types.js";
import type { FillPadGroup, FillPadItem, FillPadSection } from "../desktop/shared/types/fill-pad.js";
import { isSkillsExperience } from "../experience/experience-kind.js";
import { educationFields } from "../resume/education-fields.js";
import { plainText } from "./plain-text.js";

type Field = [key: string, label: string, value: string | null | undefined, date?: boolean];

function items(prefix: string, fields: readonly Field[]): FillPadItem[] {
  return fields.flatMap(([key, label, value, date]) => value?.trim()
    ? [{ id: `${prefix}:${key}`, label, value: value.trim(), ...(date ? { date: true as const } : {}) }] : []);
}

export function contactSection(profile: Partial<UserProfile>): FillPadSection {
  const email = profile.contactEmail?.trim() || profile.email;
  const basic: Field[] = [
    ["name", "姓名", profile.fullName], ["phone", "手机", profile.phone], ["email", "邮箱", email],
    ["city", "所在城市", profile.location],
  ];
  const filled = items("profile", [
    ...basic,
    ["linkedin", "LinkedIn", profile.linkedinUrl], ["github", "GitHub", profile.githubUrl],
    ["website", "个人网站", profile.personalWebsite], ["title", "当前职位", profile.currentTitle],
    ["company", "当前公司", profile.currentCompany],
    ["years", "工作年限", profile.yearsOfExperience === null || profile.yearsOfExperience === undefined
      ? "" : String(profile.yearsOfExperience)],
    ["salary", "期望薪资", profile.expectedSalary], ["availability", "到岗时间", profile.availability],
    ["languages", "语言能力", profile.languages?.join("、")], ["certificates", "证书", profile.certificates?.join("、")],
  ]);
  const missing = basic.filter(([, , value]) => !value?.trim()).map(([, label]) => label);
  return {
    id: "contact", title: "基本信息",
    groups: filled.length ? [{ id: "contact", title: "", items: filled }] : [],
    ...(missing.length ? { missing: { text: "还没有填：{fields}", fields: missing, page: "profile" as const } } : {}),
  };
}

export function experienceSections(all: readonly ExperienceSummary[]): FillPadSection[] {
  const own = all.filter((item) => item.status === "active" && !item.deletedAt).sort(latestFirst);
  const of = (test: (item: ExperienceSummary) => boolean, build: (item: ExperienceSummary) => FillPadGroup) =>
    own.filter(test).map(build).filter((group) => group.items.length);
  const section = (id: string, title: string, groups: FillPadGroup[], none?: string): FillPadSection => ({
    id, title, groups,
    ...(!groups.length && none ? { missing: { text: none, page: "experiences" as const } } : {}),
  });
  return [
    section("education", "教育经历", of((item) => item.category === "education", education), "还没有教育经历"),
    section("work", "工作和实习", of((item) => item.category === "work", work), "还没有工作或实习经历"),
    section("project", "项目经历", of((item) => item.category === "project", project), "还没有项目经历"),
    section("other", "其他经历", of((item) => item.category === "volunteer" ||
      (item.category === "other" && !isSkillsExperience(item)), work)),
    section("skills", "专业技能", of(isSkillsExperience, skills)),
  ].filter((entry) => entry.groups.length || entry.missing);
}

function period(item: ExperienceSummary): Field[] {
  return [["start", "开始时间", item.startDate, true], ["end", "结束时间", item.endDate, true]];
}

function about(item: ExperienceSummary): Field {
  return ["description", "描述", plainText(item.currentRevision?.content ?? "")];
}

function group(item: ExperienceSummary, title: string, fields: Field[]): FillPadGroup {
  const id = `experience:${item.id}`;
  return { id, title, items: items(id, fields) };
}

function education(item: ExperienceSummary): FillPadGroup {
  const { school, major, degree } = educationFields({
    title: item.title, organization: item.organization ?? "", role: item.role ?? "",
  } as Parameters<typeof educationFields>[0]);
  return group(item, school || item.title, [
    ["school", "学校", school], ["major", "专业", major], ["degree", "学历", degree],
    ...period(item), ["location", "地点", item.location], about(item),
  ]);
}

function work(item: ExperienceSummary): FillPadGroup {
  const company = item.organization?.trim() || item.title;
  return group(item, company, [
    ["organization", "公司或组织", company], ["role", "职位", item.role],
    ...period(item), ["location", "地点", item.location], about(item),
  ]);
}

function project(item: ExperienceSummary): FillPadGroup {
  return group(item, item.title, [
    ["title", "项目名称", item.title], ["role", "担任角色", item.role], ["organization", "所在单位", item.organization],
    ...period(item), about(item),
  ]);
}

function skills(item: ExperienceSummary): FillPadGroup {
  return group(item, item.title, [about(item)]);
}

function latestFirst(left: ExperienceSummary, right: ExperienceSummary): number {
  const end = (item: ExperienceSummary) => item.endDate === "present" ? "9999" : item.endDate ?? item.startDate ?? "";
  return end(right).localeCompare(end(left)) || (right.startDate ?? "").localeCompare(left.startDate ?? "");
}
