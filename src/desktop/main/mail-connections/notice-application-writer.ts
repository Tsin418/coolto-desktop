import type { JdReader, JdWriter } from "../../../api/types.js";
import { comparable } from "../../../inbox-signals/mail-company.js";
import type { NewApplicationNames } from "../../../inbox-signals/mail-update-types.js";
import type { ApplicationRecord } from "../../../tracker/types.js";
import type { ApplicationSyncStore } from "../application-library/application-sync-store.js";

export interface NoticeApplicationWriter {
  create(names: NewApplicationNames, fromMail: boolean): Promise<ApplicationRecord>;
}

/**
 * Records an application the user made outside the app. It is tied to the saved job of that company and
 * title, or to a new one whose description is still empty. How and when it was sent is not known.
 */
export function noticeApplicationWriter(stores: {
  jobs: Pick<JdReader, "listJds"> & JdWriter;
  applications: Pick<ApplicationSyncStore, "createApplication">;
}): NoticeApplicationWriter {
  return {
    create: async ({ companyName, roleName }, fromMail) => {
      const saved = (await stores.jobs.listJds({ limit: 500 })).items.find((job) =>
        comparable(job.title) === comparable(roleName) && comparable(job.company ?? "") === comparable(companyName));
      const job = saved ?? await stores.jobs.createJd({
        title: roleName, company: companyName, rawText: "", sourceKind: "manual",
      });
      return stores.applications.createApplication({
        jdId: job.id, resumeId: null, companyName, roleName,
        deliveryMethod: "other", source: fromMail ? "email" : "other", appliedAt: null,
      });
    },
  };
}
