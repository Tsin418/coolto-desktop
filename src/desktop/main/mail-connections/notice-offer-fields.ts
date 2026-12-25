import type { OfferTerms } from "../../../inbox-signals/notice-offer.js";
import { localDay } from "../../../tracker/deadlines.js";
import type { ApplicationOffer } from "../../../tracker/offer.js";

/** What the notice says over what is stored; what it does not say stays as it was. */
export function offerFields(
  stored: ApplicationOffer, terms: OfferTerms, dueAt: string | undefined,
): { values: ApplicationOffer; periodUnknown: boolean } {
  const { salaryPeriod, ...read } = terms;
  const values: ApplicationOffer = {
    ...stored, ...read, ...salaryPeriod ? { salaryPeriod } : {}, ...dueAt ? { replyBy: localDay(dueAt) } : {},
  };
  return { values, periodUnknown: terms.salary !== undefined && !salaryPeriod };
}

