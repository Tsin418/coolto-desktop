import { strict as assert } from "node:assert";
import { test } from "node:test";

import {
  matchedRequirementIdsForText,
  sourceSupportsRequirement,
  textSupportsRequirement,
} from "../src/resume/quality/requirement-coverage.js";
import type {
  ResumeSourceRequirementSnapshot,
  ResumeSourceSnapshot,
} from "../src/resume/source-types.js";

function requirement(
  id: string,
  text: string,
  keywords: string[],
): ResumeSourceRequirementSnapshot {
  return {
    id,
    text,
    category: "technology",
    importance: "high",
    keywords,
    weight: null,
    v2Importance: "must_have",
    v2Category: "technology",
  };
}

function snapshot(
  content: string,
  requirements: ResumeSourceRequirementSnapshot[],
): ResumeSourceSnapshot {
  return {
    schemaVersion: "resume-source-snapshot-v1",
    capturedAt: "2026-01-01T00:00:00.000Z",
    sourceFingerprint: "fp",
    profile: {} as never,
    jd: {
      id: "jd", title: "Backend", company: null, targetRole: null, rawText: "x",
      requirements, serverHash: null, contentHash: "h", requirementsOrigin: "parsed",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    experiences: [{
      id: "exp-1", category: "work", title: "t", organization: null,
      role: null, location: null, startDate: null, endDate: null, tags: [],
      resumeSectionKey: null, resumeSectionLabel: null, revisionId: "rev-1",
      serverRevisionHash: null, contentHash: "hash-1", content,
      updatedAt: "2026-01-01T00:00:00.000Z",
    }],
    template: {} as never,
  };
}

const go = requirement("go", "Proficient in Go", ["Go"]);
const ai = requirement("ai", "AI experience", ["AI"]);
const java = requirement("java", "Java backend", ["Java"]);
const cpp = requirement("cpp", "C++ systems", ["C++"]);
const csharp = requirement("csharp", "C# services", ["C#"]);
const wordpress = requirement("wp", "WordPress sites", ["WordPress"]);
const office = requirement("office", "熟练使用办公常用工具", ["办公常用工具"]);

test("Latin requirement terms match whole words, not substrings", () => {
  const cases: [ResumeSourceRequirementSnapshot, string][] = [
    [go, "Built a ranking algorithm and Google Analytics dashboards"],
    [ai, "Maintained the email delivery pipeline"],
    [java, "Wrote JavaScript front-end widgets"],
  ];
  for (const [req, text] of cases) {
    const snap = snapshot(text, [req]);
    assert.deepEqual(matchedRequirementIdsForText(snap, text), [], text);
    assert.equal(sourceSupportsRequirement(snap, req), false, text);
    assert.equal(textSupportsRequirement(req, text), false, text);
  }
});

test("Latin requirement terms still match real mentions", () => {
  const cases: [ResumeSourceRequirementSnapshot, string][] = [
    [go, "Rewrote the billing service in Go."],
    [go, "熟悉Go语言并发编程"],
    [ai, "Shipped AI-assisted triage"],
    [java, "Java/Spring Boot microservices"],
    [java, "Python+Java 数据管道"],
    [cpp, "Optimized C++ hot paths"],
    [csharp, "Maintained C# services on .NET"],
  ];
  for (const [req, text] of cases) {
    const snap = snapshot(text, [req]);
    assert.deepEqual(matchedRequirementIdsForText(snap, text), [req.id], text);
    assert.equal(sourceSupportsRequirement(snap, req), true, text);
  }
});

test("C++ and C# are not covered by a bare C or by each other", () => {
  assert.equal(textSupportsRequirement(cpp, "Wrote C firmware"), false);
  assert.equal(textSupportsRequirement(csharp, "Wrote C++ firmware"), false);
});

test("synonym groups are picked by whole term, not by substring", () => {
  // "wordpress" contains "word" but is not the Office synonym group.
  assert.equal(textSupportsRequirement(wordpress, "Built Excel models"), false);
  // A real Office term still resolves through its synonym group.
  assert.equal(textSupportsRequirement(office, "Built Excel models"), true);
  // Synonyms themselves match as whole words: "officer" is not "office".
  assert.equal(textSupportsRequirement(office, "Worked as a loan officer"), false);
});

test("CJK requirement terms keep substring matching", () => {
  const finance = requirement("fin", "财务建模", ["财务建模"]);
  assert.equal(textSupportsRequirement(finance, "搭建三张表财务建模体系"), true);
});

test("Go and Golang cover each other as one language", () => {
  const golang = requirement("golang", "Golang backend", ["Golang"]);
  assert.equal(textSupportsRequirement(go, "Built Golang microservices"), true);
  assert.equal(textSupportsRequirement(golang, "Rewrote the billing service in Go."), true);
  assert.equal(textSupportsRequirement(go, "Built Google Analytics dashboards"), false);
});
