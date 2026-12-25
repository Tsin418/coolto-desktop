import { emptyApplyDraft } from "../../src/apply/apply-types.js";
import { FillPadService, type FillPadSources } from "../../src/desktop/main/fill-pad/fill-pad-service.js";

export const PAD_JOB = {
  id: "jd-1", title: "后端实习生", company: "星河科技", targetRole: null, sourceUrl: "https://jobs.acme.test/1",
  delivery: { email: null }, targetedResumeIds: [],
};
type Job = typeof PAD_JOB;
export interface PadApplication { id: string; jdId: string; updatedAt: string; createdAt: string; appliedAt: string }

/** The fill window's service over data that a test can change, slow down or take away. */
export function padSetup(options: { jobs?: Job[]; resumes?: string[] } = {}) {
  const jobs = [...options.jobs ?? [PAD_JOB]];
  const applications: PadApplication[] = [];
  const written: string[] = [];
  const created: Array<Record<string, unknown>> = [];
  const profile = { fullName: "林溪", phone: "13800000000", contactEmail: "lin@example.com", location: "" };
  const letters: Record<string, string> = {};
  const answers = [
    { id: "a1", category: "other", question: "自我介绍", answer: "我是林溪", updatedAt: "" },
    { id: "a2", category: "other", question: "籍贯", answer: "浙江", updatedAt: "", copyOnly: true },
    { id: "a3", category: "other", question: "别家", answer: "x", updatedAt: "", siteScope: ["other.test"] },
  ];
  /** What a job's texts wait for. */
  const waits = new Map<string, Promise<void>>();
  const copies: unknown[] = [];
  let pending: Record<string, unknown> = {};
  let deleting = "";
  const sources: FillPadSources = {
    profile: async () => ({ ...profile }) as never,
    experiences: async () => [{
      id: "e1", category: "education", title: "某某大学", organization: "软件工程", role: "本科", location: null,
      startDate: "2021-09", endDate: "present", tags: [], status: "active", deletedAt: null,
      currentRevision: { content: "**主修**课程" },
    }] as never,
    answers: async () => structuredClone(answers) as never,
    snapshot: async () => ({
      jds: jobs.map((job) => ({ ...job, applications: applications.filter(({ jdId }) => jdId === job.id).reverse() })),
      resumes: [], applications: [],
      deliveryResumeFiles: (options.resumes ?? []).map((id, index) => ({ id, title: id, slot: index, preferred: index === 0 })),
    }) as never,
    ready: async (jdId) => {
      await waits.get(jdId);
      return {
        draft: emptyApplyDraft(jdId), emails: [], attachmentName: `林溪-${jdId}`,
        templates: { web: { subject: "", body: letters[jdId] ?? "求职信正文" }, referral: { subject: "", body: "内推请求" } },
      } as never;
    },
    records: {
      prepareCreate: async (input) => { pending = { ...input }; return { id: "p1", duplicate: null }; },
      prepareDelete: async (id) => { deleting = id; return { id: "d1" }; },
      execute: async (id) => {
        if (id === "d1") { applications.splice(applications.findIndex((item) => item.id === deleting), 1); return { id: deleting }; }
        created.push(pending);
        applications.push({ id: `app-${created.length}`, jdId: String(pending.jdId), updatedAt: "t1", createdAt: "t1", appliedAt: "t1" });
        return { id: `app-${created.length}` };
      },
      get: async (id) => ({ status: "applied", ...applications.find((item) => item.id === id)! }),
      exists: async (id) => applications.some((item) => item.id === id),
      detail: async () => ({ statusEvents: [], interviews: [], notes: [], reminders: [] }),
    },
    copyResume: async (...given) => { copies.push(given); return { filename: "r.pdf", shown: false }; },
    writeText: (value) => { written.push(value); },
  };
  const told: Array<Record<string, unknown>> = [];
  const service = new FillPadService(sources, (record) => told.push({ ...record }));
  return { answers, applications, copies, created, jobs, letters, profile, service, sources, told, waits, written };
}
