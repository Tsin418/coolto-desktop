import mammoth from "mammoth";

import { docxTextPart } from "./docx-parts.js";

/** The parts of mammoth's document tree that hold text. */
interface DocxNode {
  type: string;
  value?: string;
  children?: DocxNode[];
}

const PAGE_NUMBER = /^(?:第?\s*\d*\s*页?(?:\s*[/／,，]?\s*共?\s*\d*\s*页)?|(?:page\s*)?\d*\s*(?:(?:of|\/)\s*\d+)?)$/iu;

/**
 * The text of a Word document as a reader sees it: a row of a table on one line, a line break as
 * one, and the page header, where many resumes keep the name and the phone number.
 */
export async function docxText(content: Buffer): Promise<string> {
  let tree: DocxNode | undefined;
  await mammoth.convertToHtml({ buffer: content }, {
    transformDocument: (document: DocxNode) => {
      tree = document;
      return { ...document, children: [] };
    },
  });
  const body = blocks(tree?.children ?? []);
  const text = body.join("\n\n");
  const known = text.replace(/\s+/gu, "");
  const around = (part: "header" | "footer") => [...new Set(docxTextPart(content, part))]
    .filter((line) => !PAGE_NUMBER.test(line.replace(/\s+/gu, " ")) && !known.includes(line.replace(/\s+/gu, "")));
  return [...around("header"), text, ...around("footer")].filter(Boolean).join("\n\n");
}

/** Paragraphs and table rows, from top to bottom. */
function blocks(nodes: readonly DocxNode[]): string[] {
  return nodes.flatMap((node) => {
    if (node.type === "table") return (node.children ?? []).flatMap(rowBlocks);
    if (node.type !== "paragraph") return blocks(node.children ?? []);
    // A text box stands in the paragraph it is anchored to and has paragraphs of its own.
    const [boxes, own] = [textBoxes(node), inline(node).trim()];
    return [...own ? [own] : [], ...blocks(boxes)];
  });
}

/** "姓名 | … | 电话 | …" is one line; a cell with several paragraphs is a column of the page. */
function rowBlocks(row: DocxNode): string[] {
  const cells = (row.children ?? []).map((cell) => blocks(cell.children ?? [])).filter((cell) => cell.length > 0);
  return cells.every((cell) => cell.length === 1 && !cell[0]!.includes("\n"))
    ? [cells.map(([text]) => text).join("\t")].filter(Boolean) : cells.flat();
}

function textBoxes(node: DocxNode): DocxNode[] {
  return (node.children ?? []).flatMap((child) =>
    child.type === "paragraph" || child.type === "table" ? [child] : textBoxes(child));
}

function inline(node: DocxNode): string {
  if (node.type === "text") return node.value ?? "";
  if (node.type === "tab") return "\t";
  if (node.type === "break") return "\n";
  return (node.children ?? []).filter(({ type }) => type !== "paragraph" && type !== "table").map(inline).join("");
}
