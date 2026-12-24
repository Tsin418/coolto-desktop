import assert from "node:assert/strict";
import test from "node:test";

import { sanitizeAgentPromptInput } from "../src/desktop/main/agent-prompt-input.js";
import { createPromptMessage, messageText, takeFailedMessage } from "../src/desktop/main/agent-prompt-message.js";
import { nameFor, projectConversationMessages, requestedName } from "../src/desktop/main/conversation-presentation.js";
import {
  contextFor, conversationRuntime, fauxAgent, newConversationStore, removeConversationRunFiles, reply,
} from "./support/conversation-run-harness.js";
import { jobRequest } from "../src/desktop/renderer/src/chat/job-steps.js";
import { chatName, shownFor, wholeRequest } from "../src/desktop/renderer/src/chat/request-label.js";

test("a request of the app shows as one short line, and the model still reads all of it", () => {
  const text = jobRequest("match", "后端开发", "腾讯");
  assert.equal(text, "请为「腾讯」的岗位「后端开发」匹配经历库，并给出匹配结果。");
  const shown = shownFor(text)!;
  assert.deepEqual(shown, { text: "匹配经历：腾讯 · 后端开发", title: "腾讯 · 后端开发 · 匹配经历" });

  const message = createPromptMessage(sanitizeAgentPromptInput({ conversationId: "c", text, shown }), []);
  assert.equal(messageText(message), text);
  assert.equal(projectConversationMessages([message])[0]!.content, "匹配经历：腾讯 · 后端开发");
  assert.equal(requestedName([message]), "腾讯 · 后端开发 · 匹配经历");

  // Asked again after a failure, the chat may only have the short line.
  let kept: unknown[] = [message];
  const context = { agent: { getMessages: () => kept, replaceMessages: (next: unknown[]) => { kept = next; } } };
  assert.equal(takeFailedMessage(context as never, shown.text!), message);
});

test("a chat takes the job's name unless the user named it", () => {
  const first = createPromptMessage({ conversationId: "c", text: "帮我看看这个岗位" }, []);
  const name = "腾讯 · 后端开发 · 写简历";
  assert.equal(nameFor("新对话", [first], name), name);
  assert.equal(nameFor("帮我看看这个岗位", [first], name), name, "still only the first message");
  assert.equal(nameFor("我起的名字", [first], name), undefined);
  assert.equal(nameFor("字节 · 前端 · 写简历", [first], name), undefined, "the first job's name stays");
});

test("without a job a chat is named after what is done and when", () => {
  assert.match(chatName({ doing: "整理简历" }, new Date(2026, 11, 24, 15, 30)), /^整理简历 · 12\D*24\D+15:30/u);
});

test("what the window says to show is cut to one short line", () => {
  const { shown } = sanitizeAgentPromptInput({ conversationId: "c", text: "x",
    shown: { text: `a\n${"b".repeat(400)}`, title: 7 as never } });
  assert.equal(shown!.text!.length, 300);
  assert.equal(shown!.title, undefined);
});

test("editing or asking again after a restart sends the whole request, not its short line", () => {
  const text = "请为「字节」的岗位「前端」匹配经历库，并给出匹配结果。（重启前发出）";
  const stored = createPromptMessage({ conversationId: "c", text, shown: { text: "匹配经历：字节 · 前端" } }, []);
  const [message] = projectConversationMessages([stored]);
  assert.equal(message!.original, text);
  assert.equal(shownFor(text), undefined, "a new process knows nothing of the request");
  assert.equal(wholeRequest(message!), text);
  assert.equal(shownFor(text)!.text, "匹配经历：字节 · 前端");

  const [typed] = projectConversationMessages([createPromptMessage({ conversationId: "c", text: "你好" }, [])]);
  assert.equal(typed!.original, undefined);
  assert.equal(wholeRequest(typed!), "你好");
});

test("after the run the chat still shows the short line and keeps the name", async (context) => {
  context.after(removeConversationRunFiles);
  const store = newConversationStore();
  const { agent } = fauxAgent([reply("匹配好了。")]);
  const runtime = conversationRuntime(() => contextFor(agent), store);
  const { id } = await store.create();
  const text = jobRequest("match", "算法工程师", "字节");

  const detail = await runtime.prompt({ conversationId: id, text, shown: shownFor(text)! });

  assert.deepEqual([detail.messages[0]!.content, detail.messages[0]!.original], ["匹配经历：字节 · 算法工程师", text]);
  const reopened = await newConversationStore().get(id);
  assert.equal(reopened.messages[0]!.content, "匹配经历：字节 · 算法工程师");
  assert.equal(reopened.title, "字节 · 算法工程师 · 匹配经历");
});

test("what a chat is doing moves on in the name the app gave it, and a name of the user stays", async (context) => {
  context.after(removeConversationRunFiles);
  const store = newConversationStore();
  const savedJob = { proposalId: "p", status: "saved", company: "腾讯", title: "后端开发" } as never;
  const resume = (artifactId: string) => ({ artifactId, checkpointId: null, title: "简历", createdAt: new Date().toISOString() });
  const { agent } = fauxAgent([reply("好的。"), reply("好的。")]);
  const runtime = conversationRuntime(() => contextFor(agent), store);
  const { id } = await store.create();
  await store.addSavedJd(id, savedJob);
  assert.equal((await store.get(id)).title, "腾讯 · 后端开发 · 看岗位");

  // Asked for with the app's button.
  const prep = { text: "准备面试：腾讯 · 后端开发", title: "腾讯 · 后端开发 · 面试准备" };
  assert.equal((await runtime.prompt({ conversationId: id, text: "请帮我准备面试", shown: prep })).title, prep.title);
  // Written after it was asked for in the user's own words.
  await store.addResumeArtifact(id, resume("a1"));
  assert.equal((await store.get(id)).title, "腾讯 · 后端开发 · 写简历");
  // Saving the run again does not bring the older step back, nor does another job take the name.
  const other = { text: "匹配经历：字节 · 前端", title: "字节 · 前端 · 匹配经历" };
  assert.equal((await runtime.prompt({ conversationId: id, text: "看看另一个岗位", shown: other })).title, "腾讯 · 后端开发 · 写简历");

  await store.rename(id, "腾讯 · 后端开发 · 我的笔记");
  await store.addResumeArtifact(id, resume("a2"));
  assert.equal((await store.get(id)).title, "腾讯 · 后端开发 · 我的笔记");
});
