import { greenhouseBoard, leverBoard } from "../../src/job-search/boards/greenhouse-lever.js";
import type { JobBoard } from "../../src/job-search/boards/index.js";
import { PoliteJobFetcher } from "../../src/job-search/job-reader.js";

/** Reads a board the way the app does, from an answer given by the test. */
function read(board: JobBoard) {
  return async (key: string, answer: () => Promise<Response>) => {
    const fetcher = new PoliteJobFetcher(answer, { spacingMs: 0 });
    const page = await board.read(key, { keyword: "", city: "" }, fetcher.reader(board.hosts(key)));
    return { listings: page.jobs.map((job) => ({ ...job, role: job.title, description: job.text })) };
  };
}
export const readGreenhouse = read(greenhouseBoard);
export const readLever = read(leverBoard);
