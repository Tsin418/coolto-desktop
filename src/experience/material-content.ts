/** What the app itself adds to the text of an experience; the user never wrote or needs it. */
const MARKERS = [
  // The fingerprint of an imported source: the same source is not added twice.
  /^【材料指纹：[0-9a-f]{64}】$/u,
  // A material linked by the user, then one line for each cited place in it.
  /^【材料引用】mat[\w-]+$/u,
  /^\{"schema":"material\.citation",.*\}$/u,
];

const SOURCE_HEADING = /^【材料沉淀：(.+)｜(\d{4}-\d{2}-\d{2})】$/u;
/** Names the app gives to the parts of a source. Any other name, such as a chapter, is text. */
const PART_NAME = /^(?:第 \d+ 页|文档正文|网页正文|用户补充|所选原文片段 \d+)(?:（\d+\/\d+）)?$/u;

/** Where an imported text came from: a file, a page or a chat, and the day it was added. */
export interface ExperienceTextSource { name: string; date: string }

const FROM_CHAT = new Set(["用户直接补充", "对话补充材料"]);

export function isChatSource(name: string): boolean {
  return FROM_CHAT.has(name);
}

export function materialSources(content: string): ExperienceTextSource[] {
  return content.split("\n").flatMap((line) => {
    const [, name, date] = SOURCE_HEADING.exec(line.trim()) ?? [];
    return name && date ? [{ name, date }] : [];
  });
}

export function materialSourceHeading({ name, date }: ExperienceTextSource): string {
  return `【材料沉淀：${name.replace(/\s+/gu, " ").trim()}｜${date}】`;
}

/** The part with its name above it, when the name tells the reader something. */
export function materialPart(name: string, text: string): string {
  return PART_NAME.test(name) ? text : `【${name}】\n${text}`;
}

export function stripMaterialMarkers(content: string): string {
  return splitMaterialMarkers(content).text;
}

/**
 * The text for people and models, and the lines that must survive an edit of it: the markers and
 * the headings of the sources, which are shown below the text. The names of parts are in neither.
 */
export function splitMaterialMarkers(content: string): { text: string; markers: string } {
  const text: string[] = [];
  const markers: string[] = [];
  let imported = false;
  let removed = false;
  for (const line of content.split("\n")) {
    const trimmed = line.trim();
    const heading = SOURCE_HEADING.test(trimmed);
    const kept = heading || MARKERS.some((marker) => marker.test(trimmed));
    imported ||= heading;
    if (kept) markers.push(trimmed);
    if (kept || (imported && isPartName(trimmed))) {
      removed = true;
    // A line that was taken out does not leave its blank lines behind.
    } else if (!removed || trimmed || text.at(-1)?.trim()) {
      text.push(line);
      removed = false;
    }
  }
  return { text: text.join("\n").trimEnd(), markers: markers.join("\n") };
}

export function joinMaterialMarkers(text: string, markers: string): string {
  return text && markers ? `${text}\n\n${markers}` : text;
}

/** Saved resumes point into this text by position, so the headings of the sources stay in it. */
export function resumeSourceText(content: string): string {
  return content.split("\n").filter((line) => !MARKERS.some((marker) => marker.test(line.trim())))
    .join("\n").trimEnd();
}

/**
 * True when `position` lies in a heading the app wrote above added material: its source with the
 * day, or the name of a section below that. People see where a text came from; it is no fact.
 */
export function isMaterialHeading(content: string, position: number): boolean {
  const start = content.lastIndexOf("\n", position - 1) + 1;
  const end = content.indexOf("\n", position);
  const line = content.slice(start, end < 0 ? undefined : end).trim();
  if (SOURCE_HEADING.test(line)) return true;
  return /^【[^】]+】$/u.test(line) && content.slice(0, start).split("\n").some((above) => SOURCE_HEADING.test(above.trim()));
}

function isPartName(line: string): boolean {
  return line.startsWith("【") && line.endsWith("】") && PART_NAME.test(line.slice(1, -1));
}
