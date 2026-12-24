import { decodeHtmlEntities } from "../../net/html-entities.js";
import { foundJob, foundJobs } from "../found-job.js";
import { sections, SITE_CHANGED } from "../job-text.js";
import { boardSource, nameFromKey, type JobBoard } from "./types.js";

/** The feed is flat XML that the system writes itself, so its few elements are read directly. */
export const personioBoard: JobBoard = {
  provider: "personio", name: "Personio",
  hosts: (key) => [`${key}.jobs.personio.de`],
  pageUrl: (key) => `https://${key}.jobs.personio.de/`,
  read: async (key, _query, read) => {
    const xml = await read.text(`https://${key}.jobs.personio.de/xml?language=en`);
    if (!xml.includes("<workzag-jobs")) throw new Error(SITE_CHANGED);
    const positions = [...xml.matchAll(/<position>([\s\S]*?)<\/position>/gu)].map(([, body]) => body!);
    const { jobs } = foundJobs(positions.map((body) => {
      const head = body.replace(/<jobDescriptions(?:Combined)?>[\s\S]*?<\/jobDescriptions(?:Combined)?>/gu, "");
      const id = element(head, "id");
      const texts = [...(/<jobDescriptions>([\s\S]*?)<\/jobDescriptions>/u.exec(body)?.[1] ?? "")
        .matchAll(/<jobDescription>([\s\S]*?)<\/jobDescription>/gu)];
      return foundJob(boardSource("personio", key), "Personio", {
        externalId: id, title: element(head, "name"), company: element(head, "subcompany") || nameFromKey(key),
        location: element(head, "office"), url: `https://${key}.jobs.personio.de/job/${encodeURIComponent(id)}?language=en`,
        updatedAt: element(head, "createdAt"), text: sections(texts.map(([, part]) => [element(part!, "name"), element(part!, "value")])),
      });
    }), undefined);
    return { company: null, jobs, total: jobs.length, partial: false };
  },
};

function element(xml: string, name: string): string {
  const value = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`, "u").exec(xml)?.[1]?.trim() ?? "";
  const cdata = /^<!\[CDATA\[([\s\S]*?)\]\]>$/u.exec(value)?.[1];
  return cdata ?? decodeHtmlEntities(value);
}
