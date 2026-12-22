import type { ResumeTemplateManifestEntry } from "./template";

export interface FontReadiness {
  ready: boolean;
  loadedFamilies: string[];
}

/**
 * Loads every bundled resume font, not only the ones the page text uses.
 * Measurement probes CJK widths with "水" even on an English page, which starts
 * the Chinese font load; with `font-display: block`, text whose font list reaches a
 * still-loading face prints invisibly. `loadedFamilies` keeps reporting the
 * families the page text itself uses.
 */
export async function waitForResumeFonts(
  page: HTMLElement,
  template: ResumeTemplateManifestEntry,
): Promise<FontReadiness> {
  await document.fonts.ready;
  const text = page.textContent ?? "";
  const scripts = [
    {
      family: template.fonts.chinese.family,
      sample: "中文简历",
      used: /[㐀-鿿豈-﫿]/u.test(text),
    },
    {
      family: template.fonts.english.family,
      sample: "English resume 2026",
      used: /[A-Za-z0-9]/u.test(text),
    },
    // Declared in style.css next to the template's two families; never reported.
    { family: "Liberation Serif Symbols", sample: "• – ’", used: false },
  ];
  const styles = Array.from(
    new Set([
      `${template.styles.body.font_weight} ${template.styles.body.font_size_pt}pt`,
      `${template.styles.name.font_weight} ${template.styles.name.font_size_pt}pt`,
      `${template.styles.section_heading.font_weight} ${template.styles.section_heading.font_size_pt}pt`,
    ]),
  );
  const requests = styles.flatMap((style) =>
    scripts.map((script) => ({
      specification: `${style} "${script.family}"`,
      sample: script.sample,
    })),
  );
  await Promise.all(
    requests.map((request) =>
      document.fonts.load(request.specification, request.sample),
    ),
  );
  const ready = requests.every((request) =>
    document.fonts.check(request.specification, request.sample),
  );
  const used = scripts.filter((script) => script.used);
  const reported = used.length
    ? used
    : scripts.filter((script) => script.family === template.fonts.english.family);
  return {
    ready,
    loadedFamilies: ready ? reported.map((script) => script.family) : [],
  };
}

/**
 * Waits for font loads started after readiness, such as by measurement probe
 * text. The host prints the PDF as soon as the compile result arrives.
 */
export async function settleResumeFontLoads(): Promise<void> {
  await document.fonts.ready;
}
