import { mkdir, writeFile } from "node:fs/promises";

import { getResumeFixture } from "../src/resume/fixtures.js";

// A sample that fits on one page, for `npm run pdf:export`.
const structure = getResumeFixture("additional-content-qualified");
await mkdir("local-output", { recursive: true });
await writeFile("local-output/structure.json", JSON.stringify(structure, null, 2));
const bulletCount = structure.sections
  .flatMap((section) => section.items)
  .flatMap((item) => item.bullets).length;
console.log("structure.json written, bullets:", bulletCount);
