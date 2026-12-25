/** One of the jobs on a page that lists many. */
export interface JobPageLink { title: string; url: string; company?: string; location?: string }

/** What a link to a job says about it. An empty field means that the page did not state it clearly. */
export interface JobPage {
  /** The address to keep: without the parameters that only count clicks. */
  sourceUrl: string;
  title: string;
  company: string;
  /** The page named no company; it is that of the jobs saved before from this employer's address. */
  companyFrom?: "saved";
  location: string;
  /** The posting, one line per item, without the menus and the other jobs around it. */
  rawText: string;
  required: string[];
  preferred: string[];
  /** What the user has to know before saving, such as that the job is closed. */
  notice?: string;
  /** Set when the page lists several jobs: the user picks which of them to keep. */
  jobs?: JobPageLink[];
}
