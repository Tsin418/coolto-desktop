import { Type } from "@earendil-works/pi-ai";

const categorySchema = Type.Union([
  Type.Literal("work"),
  Type.Literal("project"),
  Type.Literal("education"),
  Type.Literal("volunteer"),
  Type.Literal("other"),
]);

export const importCandidateSchema = Type.Object({
  category: categorySchema,
  title: Type.String({
    minLength: 1,
    maxLength: 200,
    description: "教育经历填写学校；其他类别填写经历或项目标题。",
  }),
  content: Type.String({
    minLength: 1,
    maxLength: 30_000,
    description:
      "保留事实、指标、技术名和每条要点，不要补充原文中没有的内容。",
  }),
  organization: Type.Optional(Type.String({
    maxLength: 200,
    description: "教育经历填写专业；其他类别填写组织。",
  })),
  role: Type.Optional(Type.String({
    maxLength: 200,
    description: "教育经历填写学位；其他类别填写角色。",
  })),
  location: Type.Optional(Type.String({ maxLength: 200 })),
  startDate: Type.Optional(
    Type.String({
      description: "YYYY-MM 或 YYYY-MM-DD（必须是真实日历日期）；未知时省略。",
    }),
  ),
  endDate: Type.Optional(
    Type.String({
      description: "YYYY-MM、YYYY-MM-DD 或 present，不得早于开始日期；未知时省略。",
    }),
  ),
  tags: Type.Optional(
    Type.Array(Type.String({ minLength: 1, maxLength: 80 }), {
      maxItems: 20,
    }),
  ),
  resumeSection: Type.Optional(Type.Object({
    key: Type.String({ minLength: 1, maxLength: 64 }),
    label: Type.String({ minLength: 1, maxLength: 120 }),
  })),
});
