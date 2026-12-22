import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import test, { after } from "node:test";

import { InterviewCalendarFiles } from "../src/desktop/main/calendar/interview-calendar-files.js";

const root = await mkdtemp(join(tmpdir(), "coolto-calendar-files-"));
after(() => rm(root, { recursive: true, force: true, maxRetries: 5 }));

function setup(name: string, answer = "") {
  const interview = {
    id: "round-1", applicationId: "app-1", roundNumber: 1, interviewType: "video",
    scheduledAt: "2026-09-02T02:00:00.000Z", timezone: "Asia/Shanghai", durationMinutes: 60 as number | null,
    locationOrLink: null, status: "scheduled", createdAt: "2026-08-01T00:00:00.000Z",
  };
  const opened: string[] = [];
  const files = new InterviewCalendarFiles(join(root, name),
    { getApplication: async () => ({ id: "app-1", companyName: 'A/B: "Acme" <CN>', roleName: "C++ 工程师." }) } as never,
    { get: async () => interview } as never, { list: async () => [] } as never,
    async (path) => { opened.push(path); return answer; });
  return { files, interview, opened };
}
const input = { applicationId: "app-1", interviewId: "round-1" };

test("the file gets a name every system accepts", async () => {
  const { files } = setup("name");
  const file = await files.build(input);
  assert.equal(file.name, "A-B- -Acme- -CN- - C++ 工程师. - 第 1 轮视频面试.ics");
  assert.match(file.content, /BEGIN:VEVENT/u);
});

test("opening writes the file for the default calendar app and replaces the earlier one", async () => {
  const { files, interview, opened } = setup("open");
  await files.open(input);
  const first = await readFile(opened[0]!, "utf8");
  assert.match(first, /DTSTART;TZID=Asia\/Shanghai:20260902T100000/u);
  interview.scheduledAt = "2026-09-03T02:00:00.000Z";
  await files.open(input);
  assert.match(await readFile(opened[1]!, "utf8"), /20260903T100000/u);
  assert.deepEqual(await readdir(dirname(opened[1]!)), [basename(opened[1]!)], "only the last file stays");
  await files.clearAll();
  await assert.rejects(readFile(opened[1]!), /ENOENT/u);
});

test("without a calendar app the user hears that saving the file works", async () => {
  const { files } = setup("none", "No application is associated with the specified file");
  await assert.rejects(files.open(input), /没有可以打开日历文件的应用，请改为保存文件/u);
});

test("an interview without a time or length, or one that is over, gives a plain answer", async () => {
  const { files, interview } = setup("invalid");
  interview.durationMinutes = null;
  await assert.rejects(files.build(input), /面试时长尚未确认/u);
  interview.durationMinutes = 60;
  interview.status = "canceled";
  await assert.rejects(files.build(input), /已取消或已完成/u);
  await assert.rejects(files.build({ applicationId: "app-2", interviewId: "round-1" }), /面试不属于当前投递/u);
});
