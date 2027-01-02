import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { WAMessage } from "@dani-dex/whatsapp/baileys";
import { WhatsAppChatState } from "../../../src/backend/messaging/whatsapp/whatsapp-chats";
import { type WhatsAppInboundContext, whatsAppInbound } from "../../../src/backend/messaging/whatsapp/whatsapp-events";

const owner = "12025550123";
const group = "12025550123-1234567890@g.us";
const otherGroup = "12025550124-1234567890@g.us";
const now = Date.now();
const context: WhatsAppInboundContext = {
  me: { number: owner, lid: null },
  openedAt: now,
  now,
  rules: { ownNumber: true, contacts: new Map(), groups: new Set([group]), readOnly: new Set() },
  chats: new WhatsAppChatState(),
  isOwnPost: () => false,
  threadOf: () => null,
  numberForLid: async () => null,
};
let counter = 0;
function message(text: string, fromMe = true, remoteJid = group): WAMessage {
  return {
    key: {
      remoteJid,
      fromMe,
      participant: `${fromMe ? owner : "12025550124"}@s.whatsapp.net`,
      id: `test-${++counter}`,
    },
    message: { conversation: text },
    messageTimestamp: Math.floor(now / 1000),
  };
}
const command = await whatsAppInbound(message("/dani Summarize the decisions"), context);
assert.ok(command?.type === "message");
assert.equal(command.message.text, "Summarize the decisions");
assert.equal(command.message.requiresLink, false);
assert.equal(command.message.authorId, owner);
assert.equal(command.message.isDirect, false);
assert.equal(await whatsAppInbound(message("Ordinary text"), context), null);
assert.equal(await whatsAppInbound(message("/dani"), context), null);
assert.equal(await whatsAppInbound(message("/dani Do work", false), context), null);
assert.equal(await whatsAppInbound(message("/dani Do work", true, otherGroup), context), null);
assert.equal(await whatsAppInbound(message("/dani Do work"), { ...context, historyOnly: true }), null);
assert.equal(
  await whatsAppInbound(message("/dani Do work"), {
    ...context,
    rules: { ...context.rules, readOnly: new Set([group]) },
  }),
  null,
);
assert.equal(
  await whatsAppInbound(message("/dani Do work"), { ...context, rules: { ...context.rules, ownNumber: false } }),
  null,
);
assert.equal(await whatsAppInbound(message("/dani Do work"), { ...context, isOwnPost: () => true }), null);
const answered = {
  ...context,
  isOwnPost: (id: string) => id === "dani-answer",
  threadOf: (id: string) => (id === "dani-answer" ? "thread" : null),
};
function reply(text: string, quotedId: string): WAMessage {
  return { ...message(text), message: { extendedTextMessage: { text, contextInfo: { stanzaId: quotedId } } } };
}
const followUp = await whatsAppInbound(reply("Also list the owners", "dani-answer"), answered);
assert.ok(followUp?.type === "message");
assert.equal(followUp.message.requiresLink, false);
assert.equal(await whatsAppInbound(reply("Thanks", "a-person"), answered), null);
answered.chats.rememberMenu("dani-menu", {
  chatJid: group,
  threadKey: "t",
  buttons: [{ action: "accept", token: "approval-token", label: "Approve" }],
});
const approval = await whatsAppInbound(reply("1", "dani-menu"), {
  ...context,
  isOwnPost: (id: string) => id === "dani-menu",
});
assert.ok(approval?.type === "action" && approval.action.type === "approval");
assert.equal(approval.action.token, "approval-token");
const directory = resolve(import.meta.dirname, "../../../.dani-build");
await mkdir(directory, { recursive: true });
await writeFile(
  resolve(directory, "whatsapp-owner-command-e2e.json"),
  JSON.stringify({ passed: true, cases: 12, liveWhatsApp: false }, null, 2),
);
process.stdout.write("WhatsApp owner-command routing: all twelve simulated packet cases passed.\n");
