import { describe, expect, it } from "vitest";
import { readMbox, splitMbox } from "./mbox";

const MBOX = [
  "From winnie@aopway.example Thu Dec  9 09:00:00 2026",
  "From: Winnie Wu <winnie@aopway.example>",
  "To: Som <somdiptonandy@example.com>",
  "Subject: =?utf-8?q?Waveguide_quote?=",
  "Date: Wed, 9 Dec 2026 09:00:00 +0000",
  "Message-ID: <abc@aopway.example>",
  "Content-Type: text/plain; charset=utf-8",
  "Content-Transfer-Encoding: quoted-printable",
  "",
  "The 25 degree sample is =24500 and ships in four weeks.",
  "From somdiptonandy@example.com Thu Dec 10 10:00:00 2026",
  "From: Som <somdiptonandy@example.com>",
  "To: Murthy <murthy@example.com>",
  "Subject: Demo build five",
  "Date: Thu, 10 Dec 2026 10:00:00 +0000",
  "Message-ID: <def@example.com>",
  "MIME-Version: 1.0",
  'Content-Type: multipart/alternative; boundary="b1"',
  "",
  "--b1",
  "Content-Type: text/plain; charset=utf-8",
  "",
  "Build five is ready for tonight.",
  "--b1",
  "Content-Type: text/html; charset=utf-8",
  "",
  "<p>Build five is ready for tonight.</p>",
  "--b1--",
  "",
].join("\n");

describe("mbox", () => {
  it("splits on From separators", () => {
    expect(splitMbox(MBOX)).toHaveLength(2);
  });

  it("reads headers, decodes quoted-printable and takes the text part of a multipart message", () => {
    const messages = readMbox(MBOX, "somdiptonandy@example.com");
    expect(messages).toHaveLength(2);
    expect(messages[0]).toMatchObject({
      id: "abc@aopway.example",
      subject: "=?utf-8?q?Waveguide_quote?=",
      outgoing: false,
    });
    expect(messages[0]?.body).toContain("$500");
    expect(messages[1]).toMatchObject({ id: "def@example.com", outgoing: true, subject: "Demo build five" });
    expect(messages[1]?.body.trim()).toBe("Build five is ready for tonight.");
  });

  it("marks nothing outgoing when the owner is unknown", () => {
    expect(readMbox(MBOX, "").every((message) => !message.outgoing)).toBe(true);
  });
});
