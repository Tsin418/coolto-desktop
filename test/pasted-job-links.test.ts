import assert from "node:assert/strict";
import test from "node:test";

import { pastedLinks } from "../src/jd/page/link-list.js";

test("several links are found, one or more to a line, with a few words beside them", () => {
  assert.deepEqual(pastedLinks("https://a.example/1\n\n字节 后端 https://b.example/2。\nwww.c.example/jobs?id=3\nhttps://a.example/1\n"),
    ["https://a.example/1", "https://b.example/2", "https://www.c.example/jobs?id=3"]);
  assert.deepEqual(pastedLinks("https://a.example/1 https://a.example/2"), ["https://a.example/1", "https://a.example/2"]);
});

test("one link, or a posting that mentions links, is no list", () => {
  assert.deepEqual(pastedLinks("https://a.example/1"), []);
  assert.deepEqual(pastedLinks("后端工程师\n岗位职责：\n1. 写代码\n投递 https://a.example/1 https://a.example/2"), []);
  assert.deepEqual(pastedLinks(`公司官网 https://a.example 上有更多介绍，${"欢迎投递".repeat(20)} https://b.example`), []);
  assert.deepEqual(pastedLinks("发到 hr@www.example.com\n或 me@example.com"), []);
});
