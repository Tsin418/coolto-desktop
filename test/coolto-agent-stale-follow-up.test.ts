import assert from "node:assert/strict";
import test from "node:test";

import { fauxAssistantMessage, fauxProvider } from "@earendil-works/pi-ai/providers/faux";

import { createCooltoAgent } from "../src/agent/create-agent.js";

// The automatic host follow-up is queued from a turn_end listener. When the
// same turn also stops the run (turn governor limit, simulated here through
// shouldStopAfterTurn), pi returns without draining its follow-up queue. That
// stale host instruction must not be injected into the next, unrelated prompt.
test("a follow-up queued by a stopped run does not leak into the next prompt", async () => {
  const faux = fauxProvider({ tokensPerSecond: 0 });
  const seen: string[] = [];
  const reply = (text: string) => (context: { messages: unknown[] }) => {
    seen.push(JSON.stringify(context.messages));
    return fauxAssistantMessage(text);
  };
  faux.setResponses([reply("first run text only"), reply("second run"), reply("extra"), reply("extra 2")] as never);
  let stopNextTurn = true;
  const agent = createCooltoAgent({
    tools: [],
    automaticFollowUp: (sequence) => sequence === 1 ? "STALE-FOLLOW-UP from run 1" : undefined,
    shouldStopAfterTurn: () => {
      const stop = stopNextTurn;
      stopNextTurn = false;
      return stop;
    },
  }, { model: faux.getModel(), streamFn: faux.provider.streamSimple.bind(faux.provider) });

  await agent.prompt("run 1");
  await agent.prompt("unrelated question in run 2");

  assert.equal(seen.length, 2, `model calls: ${seen.length}`);
  assert.equal(seen[1]!.includes("STALE-FOLLOW-UP"), false, "the stale follow-up reached the model in run 2");
  assert.equal(JSON.stringify(agent.getMessages()).includes("STALE-FOLLOW-UP"), false);
});

test("a follow-up queued during a run that continues is still delivered", async () => {
  const faux = fauxProvider({ tokensPerSecond: 0 });
  const seen: string[] = [];
  faux.setResponses([(context: { messages: unknown[] }) => {
    seen.push(JSON.stringify(context.messages));
    return fauxAssistantMessage("text only");
  }, (context: { messages: unknown[] }) => {
    seen.push(JSON.stringify(context.messages));
    return fauxAssistantMessage("done");
  }] as never);
  let followUps = 0;
  const agent = createCooltoAgent({
    tools: [],
    automaticFollowUp: () => (followUps += 1) === 1 ? "CONTINUE-WITH-TOOLS" : undefined,
  }, { model: faux.getModel(), streamFn: faux.provider.streamSimple.bind(faux.provider) });

  await agent.prompt("写简历");

  assert.equal(seen.length, 2);
  assert.ok(seen[1]!.includes("CONTINUE-WITH-TOOLS"));
});
