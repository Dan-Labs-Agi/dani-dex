import { autopilotRequestReply, parseAutopilotCommand } from "@dani-dex/contracts/agent-autopilot-command";
import { describe, expect, it } from "vitest";
import {
  type OperatorLatest,
  type OperatorPrompt,
  operatorApprovalBlock,
  operatorEventText,
  operatorListens,
  operatorSendRole,
  parseApprovalReply,
  pickOperatorAnswer,
  scrubPaths,
  takeOperatorAnswer,
} from "./operator-chat";

const owner = { id: "member-1", name: "Owner" };
const approval: OperatorPrompt = {
  key: "5/approval:9",
  kind: "approval",
  id: 9,
  goalId: 5,
  rowId: "row-a",
  cardId: null,
};
const question: OperatorPrompt = {
  key: "6/question:3",
  kind: "question",
  id: 3,
  goalId: 6,
  rowId: "row-q",
  cardId: null,
};
const quiet =
  (messageId: string | null): (() => OperatorLatest) =>
  () => ({ messageId, busy: false });

describe("operatorSendRole", () => {
  it("accepts only a local, signed-in owner", () => {
    const remote = (id: string) => id !== "member-1";
    expect(operatorSendRole(true, owner, remote)).toBe("owner");
    expect(operatorSendRole(false, owner, remote)).toBeNull();
    expect(operatorSendRole(true, { id: "member-2", name: "Guest" }, remote)).toBeNull();
    expect(operatorSendRole(true, owner, undefined)).toBeNull();
    expect(operatorSendRole(true, undefined, remote)).toBe("signed-out");
    expect(operatorSendRole(false, undefined, remote)).toBeNull();
  });
});

describe("operatorListens", () => {
  it("never takes a reply to a message or a message from someone else", () => {
    expect(operatorListens({ role: "owner", replyTo: false })).toBe(true);
    expect(operatorListens({ role: "signed-out", replyTo: false })).toBe(true);
    expect(operatorListens({ role: "owner", replyTo: true })).toBe(false);
    expect(operatorListens({ role: null, replyTo: false })).toBe(false);
  });
});

describe("parseAutopilotCommand", () => {
  it("reads the /autopilot forms and leaves /goal alone", () => {
    expect(parseAutopilotCommand("/autopilot")).toEqual({ kind: "show" });
    expect(parseAutopilotCommand(" /autopilot clear ")).toEqual({ kind: "clear" });
    expect(parseAutopilotCommand("/autopilot reset")).toEqual({ kind: "reset" });
    expect(parseAutopilotCommand("/autopilot stop 12")).toEqual({ kind: "stop", id: 12 });
    expect(parseAutopilotCommand("/autopilot stop #12")).toEqual({ kind: "stop", id: 12 });
    expect(parseAutopilotCommand("/autopilot stop")).toEqual({ kind: "stop", id: null });
    expect(parseAutopilotCommand("/autopilot stop the spam replies")).toEqual({
      kind: "add",
      text: "stop the spam replies",
    });
    expect(parseAutopilotCommand("/autopilot Mail Priya the invoice")).toEqual({
      kind: "add",
      text: "Mail Priya the invoice",
    });
    expect(parseAutopilotCommand("/goal Mail Priya")).toBeNull();
    expect(parseAutopilotCommand("/autopilots")).toBeNull();
    expect(parseAutopilotCommand("please /autopilot this")).toBeNull();
  });
});

describe("the approval card", () => {
  const event = {
    key: "5/approval:9",
    kind: "approval",
    goalId: 5,
    id: 9,
    send: {
      app: "Slack",
      tool: "SLACK_SEND_MESSAGE",
      summary: "Post the report in #dani-test",
      details: "Line one\n```\n[link](https://example.test)",
    },
  } as const;

  it("shows the exact details, and its buttons answer only that job", () => {
    const block = operatorApprovalBlock(event);
    expect(block?.spec).toMatchObject({ type: "confirm", preview: event.send.details });
    expect(block?.spec.title).toContain("#dani-test");
    expect(autopilotRequestReply(block?.blockId ?? "", "yes")).toBe("yes #5");
    expect(autopilotRequestReply(block?.blockId ?? "", "no")).toBe("no #5");
    expect(autopilotRequestReply(block?.blockId ?? "", "other")).toBeNull();
    expect(autopilotRequestReply("autopilot:x:9", "yes")).toBeNull();
    expect(autopilotRequestReply("some-agent-block", "yes")).toBeNull();
  });

  it("keeps the details inside its fence in the text for clients without the card", () => {
    expect(operatorEventText(event)).toContain(`\`\`\`\`details\n${event.send.details}\n\`\`\`\``);
  });

  it("leaves details that are too long for the card to the text", () => {
    expect(operatorApprovalBlock({ ...event, send: { ...event.send, details: "a".repeat(9_000) } })).toBeNull();
  });
});

describe("parseApprovalReply", () => {
  it("reads only a bare yes or no", () => {
    expect(parseApprovalReply(" YES ")).toBe("approve");
    expect(parseApprovalReply("send")).toBe("approve");
    expect(parseApprovalReply("n")).toBe("deny");
    expect(parseApprovalReply("cancel")).toBe("deny");
    expect(parseApprovalReply("yes please")).toBeNull();
    expect(parseApprovalReply("")).toBeNull();
  });
});

describe("pickOperatorAnswer", () => {
  it("matches the #goal forms to the right prompt", () => {
    const prompts = [approval, question];
    const nobody = () => {
      throw new Error("latest is not needed");
    };
    expect(pickOperatorAnswer("yes #5", prompts, nobody)).toMatchObject({ prompt: approval, action: "approve" });
    expect(pickOperatorAnswer("No #5", prompts, nobody)).toMatchObject({ prompt: approval, action: "deny" });
    expect(pickOperatorAnswer("answer #6 next Tuesday", prompts, nobody)).toEqual({
      prompt: question,
      action: "answer",
      text: "next Tuesday",
    });
    expect(pickOperatorAnswer("yes #6", prompts, nobody)).toBeNull();
    expect(pickOperatorAnswer("answer #5 hi", prompts, nobody)).toBeNull();
    expect(pickOperatorAnswer("yes #7", prompts, nobody)).toBeNull();
  });

  it("takes a bare answer only for one prompt whose row is the last message in a quiet chat", () => {
    expect(pickOperatorAnswer("yes", [approval], quiet("row-a"))).toMatchObject({ action: "approve" });
    expect(pickOperatorAnswer("the blue one", [question], quiet("row-q"))).toEqual({
      prompt: question,
      action: "answer",
      text: "the blue one",
    });
    expect(pickOperatorAnswer("yes", [approval], quiet("agent-asks-delete-branch"))).toBeNull();
    expect(pickOperatorAnswer("yes", [approval], () => ({ messageId: "row-a", busy: true }))).toBeNull();
    expect(pickOperatorAnswer("yes", [approval, question], quiet("row-a"))).toBeNull();
    expect(pickOperatorAnswer("yes", [{ ...approval, rowId: null }], quiet("row-a"))).toBeNull();
    expect(pickOperatorAnswer("what is this?", [approval], quiet("row-a"))).toBeNull();
    expect(pickOperatorAnswer("/plan", [question], quiet("row-q"))).toBeNull();
    expect(pickOperatorAnswer("yes", [], quiet(null))).toBeNull();
  });
});

describe("takeOperatorAnswer", () => {
  it("answers a prompt once", () => {
    const answered = new Set<string>();
    expect(takeOperatorAnswer("yes #5", [approval], quiet(null), answered)?.repeat).toBe(false);
    expect(takeOperatorAnswer("yes #5", [approval], quiet(null), answered)?.repeat).toBe(true);
    expect(takeOperatorAnswer("no #5", [approval], quiet(null), answered)?.repeat).toBe(true);
    expect(answered).toEqual(new Set(["5/approval:9"]));
  });
});

describe("scrubPaths", () => {
  it("hides key paths and limits the length", () => {
    const text = "could not read /data/operator-keys/composio.key or /keys/model.key";
    expect(scrubPaths(text, ["/data/operator-keys", "/keys/model.key", ""])).toBe(
      "could not read <keys>/composio.key or <keys>",
    );
    expect(scrubPaths("x".repeat(400), [])).toHaveLength(300);
  });
});
