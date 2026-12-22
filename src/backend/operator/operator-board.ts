import { existsSync } from "node:fs";
import { DatabaseSync, type SQLOutputValue } from "node:sqlite";
import { isDynamicRecord, isString } from "@openbot/contracts/runtime-values";

export const OPERATOR_TASK = "owner";

const APP_NAMES: Record<string, string> = { gmail: "Gmail", slack: "Slack", github: "GitHub" };

type Row = Record<string, SQLOutputValue>;

export interface OperatorSend {
  account: string;
  app: string;
  recipient: string;
  recipientName: string;
  subject: string;
  body: string;
}

export interface OperatorGoal {
  id: number;
  text: string;
  status: string;
}

export type OperatorEvent =
  | { key: string; kind: "sent"; goalId: number; send: OperatorSend }
  | { key: string; kind: "question"; goalId: number; id: number; text: string }
  | { key: string; kind: "approval"; goalId: number; id: number; send: OperatorSend }
  | { key: string; kind: "finished"; goalId: number; text: string; status: string; answer: string };

export interface OperatorBoard {
  stopped: string | null;
  goals: OperatorGoal[];
  events: OperatorEvent[];
}

const EMPTY_BOARD: OperatorBoard = { stopped: null, goals: [], events: [] };

const text = (value: SQLOutputValue | undefined): string => (isString(value) ? value : "");
const number = (value: SQLOutputValue | undefined): number => (typeof value === "number" ? value : Number(value ?? 0));

const NO_SEND: OperatorSend = { account: "", app: "", recipient: "", recipientName: "", subject: "", body: "" };

function sendArgs(
  args: SQLOutputValue | undefined,
  app: (account: string) => string,
  recipientName: (recipient: string) => string,
): OperatorSend {
  try {
    const parsed = isString(args) ? JSON.parse(args) : null;
    if (!isDynamicRecord(parsed)) return NO_SEND;
    const field = (name: string) => (isString(parsed[name]) ? parsed[name] : "");
    return {
      account: field("account"),
      app: app(field("account")),
      recipient: field("recipient"),
      recipientName: recipientName(field("recipient")),
      subject: field("subject"),
      body: field("body"),
    };
  } catch {
    return NO_SEND;
  }
}

function goalAnswer(evidence: SQLOutputValue | undefined): string {
  try {
    const parsed = isString(evidence) ? JSON.parse(evidence) : null;
    return isDynamicRecord(parsed) && isString(parsed.answer) ? parsed.answer : "";
  } catch {
    return "";
  }
}

export function readOperatorBoard(db: string, goalIds: readonly number[], nowSeconds: number): OperatorBoard {
  if (!existsSync(db)) return EMPTY_BOARD;
  const connection = new DatabaseSync(db, { readOnly: true, timeout: 2_000 });
  try {
    const all = (sql: string, ...params: (string | number)[]): Row[] => connection.prepare(sql).all(...params);
    const stopped = all(
      "SELECT coalesce(reason, 'stopped') AS reason FROM breaker WHERE task_id = ? AND tripped_at IS NOT NULL",
      OPERATOR_TASK,
    )[0];
    if (goalIds.length === 0) return { ...EMPTY_BOARD, stopped: stopped ? text(stopped.reason) : null };
    const ids = goalIds.map(() => "?").join(", ");
    const toolkits = new Map<string, string>();
    for (const row of all("SELECT alias, id, toolkit FROM account")) {
      const name = APP_NAMES[text(row.toolkit)] ?? text(row.toolkit);
      toolkits.set(`alias:${text(row.alias)}`, name);
      toolkits.set(`id:${text(row.id)}`, name);
    }
    const byAlias = (alias: string) => toolkits.get(`alias:${alias}`) ?? alias;
    const names = new Map<string, string>();
    if (all("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'recipient_name'").length > 0)
      for (const row of all("SELECT recipient, name FROM recipient_name"))
        names.set(text(row.recipient).toLowerCase(), text(row.name));
    const recipientName = (recipient: string) => names.get(recipient.toLowerCase()) ?? "";
    const goals = all(
      `SELECT id, text, status, evidence FROM goal WHERE task_id = ? AND id IN (${ids}) ORDER BY id`,
      OPERATOR_TASK,
      ...goalIds,
    );
    const sent: OperatorEvent[] = all(
      `SELECT effect_id, goal_id, args, account_id FROM effect
       WHERE task_id = ? AND state = 'verified' AND goal_id IN (${ids}) ORDER BY updated_at`,
      OPERATOR_TASK,
      ...goalIds,
    ).map((row) => ({
      key: `${number(row.goal_id)}/sent:${text(row.effect_id)}`,
      kind: "sent",
      goalId: number(row.goal_id),
      send: sendArgs(row.args, (alias) => toolkits.get(`id:${text(row.account_id)}`) ?? byAlias(alias), recipientName),
    }));
    const questions: OperatorEvent[] = all(
      `SELECT n.id, n.goal_id, n.text FROM notification n JOIN goal g ON g.id = n.goal_id
       WHERE n.task_id = ? AND n.kind != 'system' AND n.reply IS NULL AND g.status = 'open' AND n.goal_id IN (${ids})
       ORDER BY n.id`,
      OPERATOR_TASK,
      ...goalIds,
    ).map((row) => ({
      key: `${number(row.goal_id)}/question:${number(row.id)}`,
      kind: "question",
      goalId: number(row.goal_id),
      id: number(row.id),
      text: text(row.text),
    }));
    const approvals: OperatorEvent[] = all(
      `SELECT id, goal_id, args FROM approval
       WHERE task_id = ? AND status = 'pending' AND expires_at > ? AND goal_id IN (${ids}) ORDER BY id`,
      OPERATOR_TASK,
      nowSeconds,
      ...goalIds,
    ).map((row) => ({
      key: `${number(row.goal_id)}/approval:${number(row.id)}`,
      kind: "approval",
      goalId: number(row.goal_id),
      id: number(row.id),
      send: sendArgs(row.args, byAlias, recipientName),
    }));
    const finished: OperatorEvent[] = goals
      .filter((row) => text(row.status) !== "open")
      .map((row) => ({
        key: `${number(row.id)}/finished:${number(row.id)}`,
        kind: "finished",
        goalId: number(row.id),
        text: text(row.text),
        status: text(row.status),
        answer: goalAnswer(row.evidence),
      }));
    return {
      stopped: stopped ? text(stopped.reason) : null,
      goals: goals.map((row) => ({ id: number(row.id), text: text(row.text), status: text(row.status) })),
      events: [...sent, ...questions, ...approvals, ...finished],
    };
  } finally {
    connection.close();
  }
}

export interface OperatorSendOutcome {
  app: string;
  approval: string;
  approvalWhy: string;
  effect: string | null;
  effectWhy: string;
}

export function readSendOutcome(db: string, approvalId: number): OperatorSendOutcome | null {
  if (!existsSync(db)) return null;
  const connection = new DatabaseSync(db, { readOnly: true, timeout: 2_000 });
  try {
    const row: Row | undefined = connection
      .prepare(
        `SELECT a.status, a.why, e.state, e.why AS effect_why, coalesce(ac.toolkit, '') AS toolkit FROM approval a
         LEFT JOIN effect e ON e.approval_id = a.id
         LEFT JOIN account ac ON ac.alias = json_extract(a.args, '$.account')
         WHERE a.id = ? ORDER BY e.updated_at DESC LIMIT 1`,
      )
      .get(approvalId);
    if (!row) return null;
    return {
      app: APP_NAMES[text(row.toolkit)] ?? text(row.toolkit),
      approval: text(row.status),
      approvalWhy: text(row.why),
      effect: isString(row.state) ? row.state : null,
      effectWhy: text(row.effect_why),
    };
  } finally {
    connection.close();
  }
}
