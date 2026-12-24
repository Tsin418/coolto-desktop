/** A 1x1 picture over the whole page: what a scanned page looks like to pdf.js. */
export const SCANNED_PAGE = "q 612 0 0 792 0 0 cm BI /W 1 /H 1 /CS /G /BPC 8 ID \u0080 EI Q";

export const RESUME_LINES = [
  "Alice Chen", "alice@example.test", "EXPERIENCE", "Example Inc. Software Engineer 2021 - 2024",
  "Built the billing service for 2M users.", "EDUCATION", "Example University", "SKILLS", "TypeScript and Go",
];

export const textPage = (lines: readonly string[]): string => lines
  .map((line, index) => `BT /F1 11 Tf 50 ${720 - index * 24} Td (${line}) Tj ET`).join("\n");

/** One content stream per page, ASCII text only. */
export function pdfOf(pages: readonly string[]): Buffer {
  const objects: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pages.map((_, index) => `${4 + index * 2} 0 R`).join(" ")}] /Count ${pages.length} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ...pages.flatMap((stream, index) => [
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + index * 2} 0 R >>`,
      `<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`,
    ]),
  ];
  let body = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = Buffer.byteLength(body, "latin1");
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = Buffer.byteLength(body, "latin1");
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${
    offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")
  }trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, "latin1");
}
