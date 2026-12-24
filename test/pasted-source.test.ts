import assert from "node:assert/strict";
import test from "node:test";

import { fromHtmlFormat, parsePastedText, pastedSource } from "../src/desktop/main/jd-library/pasted-source.js";
import { jobAddressOfPage } from "../src/jd/page/job-address.js";

const html = (header: string, body = "<html><body>x</body></html>") => Buffer.from(`Version:0.9\r\nStartHTML:0000000105\r\n${header}${body}\0`);
const clipboard = (text: string, formats: Record<string, Buffer>) =>
  ({ readText: () => text, readBuffer: (format: string) => formats[format] ?? Buffer.alloc(0) });

test("the address a browser noted comes back cleaned, for the text that was pasted", () => {
  const copied = clipboard("职位描述\r\n负责开发", {
    "HTML Format": html("SourceURL:https://user:secret@jobs.example.com/positions/20260118?utm_source=x&city=sh\r\n"),
  });
  assert.equal(pastedSource("职位描述\n负责开发", copied, "win32"), "https://jobs.example.com/positions/20260118?city=sh");
  assert.equal(pastedSource("another text", copied, "win32"), null);
  assert.equal(pastedSource("职位描述\n负责开发", copied, "linux"), null);
});

test("on a Mac the address stands in its own entry", () => {
  const copied = clipboard("a job", { "org.chromium.source-url": Buffer.from("https://www.liepin.com/job/1971234567.shtml") });
  assert.equal(pastedSource("a job", copied, "darwin"), "https://www.liepin.com/job/1971234567.shtml");
});

test("only the notes above the page are believed", () => {
  assert.equal(fromHtmlFormat(html("", "<html>\r\nSourceURL:https://forged.example.com/job/12345\r\n</html>")), undefined);
  assert.equal(fromHtmlFormat(Buffer.from("SourceURL:https://a.example.com/job/1")), undefined);
});

test("what is not a text is refused", () => {
  for (const value of [undefined, 1, "", "  ", "x".repeat(2_000_001)]) assert.throws(() => parsePastedText(value));
});

test("the page of one job is kept as its link", () => {
  for (const address of [
    "https://www.zhipin.com/job_detail/8f3a1c2b9d4e5f6a.html", "https://www.liepin.com/a/54321987.shtml",
    "https://www.shixiseng.com/intern/inn_abc123def456", "https://boards.greenhouse.io/tallowworks/jobs/5550001",
    "https://careers.example.com/careers/senior-frontend-engineer", "https://hr.example.com/#/job/detail?id=5d1c",
    "http://127.0.0.1:5000/positions/20260118",
  ]) assert.ok(jobAddressOfPage(address), address);
  assert.equal(jobAddressOfPage("https://www.linkedin.com/jobs/search/?currentJobId=3912345678&keywords=go"),
    "https://www.linkedin.com/jobs/view/3912345678/");
  assert.equal(jobAddressOfPage("https://www.indeed.com/jobs?q=data&vjk=0123456789abcdef"),
    "https://www.indeed.com/viewjob?jk=0123456789abcdef");
});

test("a list, a chat, a search or another kind of address is not", () => {
  for (const address of [
    "https://www.zhipin.com/web/geek/job?query=前端&city=101020100", "https://www.zhipin.com/web/geek/chat?id=123456",
    "https://www.liepin.com/zhaopin/?key=java", "https://www.lagou.com/wn/jobs?kd=java", "https://sou.zhaopin.com/sou/?jl=538",
    "https://www.linkedin.com/feed/", "https://www.linkedin.com/messaging/thread/2-abc123def456/", "https://www.zhipin.com/",
    "https://careers.example.com/careers", "https://we.51job.com/pc/search?keyword=java&jobArea=020000",
    "file:///C:/jobs/1234.html", "javascript:alert(1)", "not an address", `https://example.com/jobs/${"a1".repeat(1500)}`,
  ]) assert.equal(jobAddressOfPage(address), null, address);
});
