import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { expect, it } from "vitest";
import type { IngressDelivery } from "../backend/messaging/messaging-types";
import { DirectTelegram } from "./telegram-direct";

it("links with a local code, receives messages and sends replies through the bot token", async () => {
  const sent: unknown[] = [];
  const queue: unknown[] = [];
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      const method = (request.url ?? "").split("/").pop();
      const body: unknown = JSON.parse(Buffer.concat(chunks).toString() || "{}");
      const reply = (result: unknown) => {
        response.setHeader("content-type", "application/json");
        response.end(JSON.stringify({ ok: true, result }));
      };
      if (method === "getMe") reply({ id: 42, username: "testbot" });
      else if (method === "sendMessage") {
        sent.push(body);
        reply({ message_id: 7 });
      } else if (method === "getUpdates") setTimeout(() => reply(queue.splice(0)), 50);
      else reply({});
    });
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const port = (server.address() as AddressInfo).port;
  process.env.DANI_TELEGRAM_API_BASE = `http://127.0.0.1:${port}`;
  const file = join(mkdtempSync(join(tmpdir(), "tg-")), "telegram-bot-token");
  writeFileSync(file, "123:abc");
  const direct = new DirectTelegram(file);
  expect(direct.configured()).toBe(true);
  const seen: Array<{ chat: string; delivery: IngressDelivery }> = [];
  direct.handle((chat, delivery) => Effect.sync(() => (seen.push({ chat, delivery }), { status: 200 as const })));
  const link = await Effect.runPromise(direct.createLink());
  expect(link.botUsername).toBe("testbot");
  const message = (text: string, id: number) => ({ update_id: id, message: { message_id: id, text, chat: { id: 99, type: "private", first_name: "Som" }, from: { id: 5 } } });
  queue.push(message(`/start ${link.code}`, 1), message("hello", 2), message("/start wrongwrongwrongwrongwrongwrongwrong", 3));
  for (let i = 0; i < 40 && seen.length < 3; i++) await new Promise((resolve) => setTimeout(resolve, 50));
  expect(seen.map((item) => item.delivery.platform === "telegram" && item.delivery.linked)).toEqual([true, false, false]);
  expect(seen[0]?.chat).toBe("99");
  const result = await Effect.runPromise(direct.gateway.call("42", "sendMessage", { chat_id: 99, text: "hi" }));
  expect(result.messageId).toBe(7);
  expect(sent).toHaveLength(1);
  await direct.setToken("");
  server.close();
});
