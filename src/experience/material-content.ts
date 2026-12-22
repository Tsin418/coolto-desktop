/** What the app itself adds below the text of an experience; the user never wrote or needs it. */
const MARKERS = [
  // The fingerprint of an imported source: the same source is not added twice.
  /^【材料指纹：[0-9a-f]{64}】$/u,
  // A material linked by the user, then one line for each cited place in it.
  /^【材料引用】mat[\w-]+$/u,
  /^\{"schema":"material\.citation",.*\}$/u,
];

export function stripMaterialMarkers(content: string): string {
  return splitMaterialMarkers(content).text;
}

/** The text for people and models, and the marker lines that must survive an edit of it. */
export function splitMaterialMarkers(content: string): { text: string; markers: string } {
  const text: string[] = [];
  const markers: string[] = [];
  for (const line of content.split("\n")) {
    (MARKERS.some((marker) => marker.test(line.trim())) ? markers : text).push(line);
  }
  return { text: text.join("\n").trimEnd(), markers: markers.join("\n") };
}

export function joinMaterialMarkers(text: string, markers: string): string {
  return text && markers ? `${text}\n\n${markers}` : text;
}
