/** What the app makes of a pasted text: a whole page, several jobs, or one. */
import { payInPosting } from "../../src/apply/posting-delivery.js";
import { readPastedPage } from "../../src/jd/page/pasted-page.js";
import { readJdTextHints } from "../../src/jd/requirement-lines.js";
import { splitPostings } from "../../src/jd/several-postings.js";
import type { ExpectedJob } from "./posting-samples.js";

export function readPosting(text: string): ExpectedJob[] {
  const page = readPastedPage(text);
  if (page) return [job(page.title, page.company, page.location, page.rawText)];
  const parts = splitPostings(text);
  if (parts.length > 1) return parts.map((part) => {
    const hints = readJdTextHints(part.text);
    return job(part.title, hints.company, hints.location, part.text, hints.sourceUrl);
  });
  const hints = readJdTextHints(text);
  return [job(hints.title, hints.company, hints.location, text, hints.sourceUrl)];
}

function job(title = "", company = "", location = "", text = "", link = ""): ExpectedJob {
  return { title, company, location, pay: payInPosting(text) ?? "", link };
}
