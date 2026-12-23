import { Type } from "@earendil-works/pi-ai";

const namedTier = Type.Union([
  Type.Literal("main"),
  Type.Literal("secondary"),
  Type.Literal("utility"),
]);
const tier = Type.Union([
  namedTier,
  Type.String({
    minLength: 1,
    description: "只允许 main、secondary、utility；教育和明确 skills 来源请省略 tier",
  }),
  Type.Null(),
]);

export const createWorkspaceParameters = Type.Object({
  generationStrategy: Type.Optional(Type.Union([
    Type.Literal("tailored"),
    Type.Literal("general"),
  ])),
  selectionPolicy: Type.Optional(Type.Union([
    Type.Literal("relevance"),
    Type.Literal("user_directed"),
  ])),
  focusExperienceId: Type.Optional(Type.String({
    minLength: 1,
    description: "仅 user_directed 使用；唯一明显相关、应多分配正文行数的指定经历 ID",
  })),
  jdId: Type.Optional(Type.String({ minLength: 1 })),
  baseResumeId: Type.Optional(Type.String({
    minLength: 1,
    description: "仅使用 find_resume_reuse_candidates/get_resume 核验后由 Agent 选择的历史 Resume ID",
  })),
  baseDraftArtifactId: Type.Optional(Type.String({
    minLength: 1,
    description: "仅使用 find_resume_reuse_candidates/get_resume 核验后的合格本地 ResumeDraft artifactId",
  })),
  language: Type.Union([Type.Literal("zh-CN"), Type.Literal("en-US")]),
  experiences: Type.Array(Type.Object({
    experienceId: Type.String({
      description: "原样使用 search_experiences 返回的 exp_... 短 id",
      minLength: 1,
    }),
    tier: Type.Optional(tier),
    localizedPosition: Type.Optional(Type.String({
      minLength: 1,
      maxLength: 100,
      description: "按 language 翻译出的单一目标语言职位名；项目、志愿等经历填角色（role）的译名，没有角色时省略",
    })),
  }), { description: "经历库里没有可用的非教育经历时传空数组，宿主会说明用户还需要补充什么" }),
  educationCoursework: Type.Optional(Type.Array(Type.Object({
    experienceId: Type.String({
      minLength: 1,
      description: "对应教育经历的短 id；没有明确课程的教育经历不要提交",
    }),
    sourceQuote: Type.String({
      minLength: 1,
      description: "逐字复制包含全部所列课程名的原始教育经历片段",
    }),
    courses: Type.Array(Type.String({ minLength: 1, maxLength: 120 }), {
      minItems: 1,
      description: "sourceQuote 中明确出现的课程名称；保持原语言，不翻译",
    }),
  }))),
});
