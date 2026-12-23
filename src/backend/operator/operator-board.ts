import { existsSync } from "node:fs";
import { DatabaseSync, type SQLOutputValue } from "node:sqlite";
import { isDynamicRecord, isString } from "@dani-dex/contracts/runtime-values";

export const OPERATOR_TASK = "owner";

type Row = Record<string, SQLOutputValue>;

export interface OperatorSend {
  app: string;
  tool: string;
  summary: string;
  details: string;
}

export interface OperatorGoal {
  id: number;
  text: string;
  status: string;
}

export type OperatorEvent =
  | { key: string; kind: "sent"; goalId: number; send: OperatorSend }
  | { key: string; kind: "question"; goalId: number; id: number; text: string; connect: string[] }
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

export type AppName = (tool: string) => string;

function readableDetails(value: unknown): string {
  if (isString(value)) return value;
  if (!isDynamicRecord(value)) return JSON.stringify(value);
  return Object.entries(value)
    .filter(([, entry]) => entry !== null && entry !== "")
    .map(([name, entry]) => {
      const shown = isString(entry) ? entry : JSON.stringify(entry);
      return `${name.replaceAll("_", " ")}:${shown.includes("\n") ? "\n" : " "}${shown}`;
    })
    .sort((left, right) => left.length - right.length)
    .join("\n");
}

function actionOf(args: SQLOutputValue | undefined, appName: AppName): OperatorSend {
  const parsed = (() => {
    try {
      return isString(args) ? JSON.parse(args) : null;
    } catch {
      return null;
    }
  })();
  if (!isDynamicRecord(parsed)) return { app: "", tool: "", summary: "", details: "" };
  const field = (name: string) => (isString(parsed[name]) ? parsed[name] : "");
  if (isDynamicRecord(parsed.arguments))
    return {
      app: appName(field("tool")),
      tool: field("tool"),
      summary: field("summary"),
      details: readableDetails(parsed.arguments),
    };
  return {
    app: appName(field("account")),
    tool: "",
    summary: field("recipient"),
    details: [field("subject"), field("body")].filter(Boolean).join("\n\n"),
  };
}

function appSlugs(value: SQLOutputValue | undefined): string[] {
  try {
    const parsed = isString(value) ? JSON.parse(value) : null;
    return Array.isArray(parsed) ? parsed.filter(isString) : [];
  } catch {
    return [];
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

export function readOperatorBoard(
  db: string,
  goalIds: readonly number[],
  nowSeconds: number,
  appName: AppName,
): OperatorBoard {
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
    const goals = all(
      `SELECT id, text, status, evidence FROM goal WHERE task_id = ? AND id IN (${ids}) ORDER BY id`,
      OPERATOR_TASK,
      ...goalIds,
    );
    const sent: OperatorEvent[] = all(
      `SELECT effect_id, goal_id, args FROM effect
       WHERE task_id = ? AND state = 'verified' AND goal_id IN (${ids}) ORDER BY updated_at`,
      OPERATOR_TASK,
      ...goalIds,
    ).map((row) => ({
      key: `${number(row.goal_id)}/sent:${text(row.effect_id)}`,
      kind: "sent",
      goalId: number(row.goal_id),
      send: actionOf(row.args, appName),
    }));
    const questions: OperatorEvent[] = all(
      `SELECT n.id, n.goal_id, n.text, m.value AS connect FROM notification n
       LEFT JOIN meta m ON m.key = 'connect:' || n.id JOIN goal g ON g.id = n.goal_id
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
      connect: appSlugs(row.connect),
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
      send: actionOf(row.args, appName),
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

export function readWorkMark(db: string): string {
  if (!existsSync(db)) return "";
  const connection = new DatabaseSync(db, { readOnly: true, timeout: 2_000 });
  try {
    const row: Row | undefined = connection
      .prepare(
        `SELECT (SELECT count(*) FROM effect WHERE state = 'verified') AS actions,
                (SELECT coalesce(sum(rev), 0) FROM source_note WHERE id LIKE 'progress:%') AS notes`,
      )
      .get();
    return `${row?.actions}/${row?.notes}`;
  } finally {
    connection.close();
  }
}

export function readNextWake(db: string, nowSeconds: number): number | null {
  if (!existsSync(db)) return null;
  const connection = new DatabaseSync(db, { readOnly: true, timeout: 2_000 });
  try {
    const row: Row | undefined = connection
      .prepare(
        `SELECT min(CAST(m.value AS INTEGER)) AS at FROM goal g JOIN meta m ON m.key = 'wake:' || g.id
         WHERE g.task_id = ? AND g.status = 'open' AND CAST(m.value AS INTEGER) > ?`,
      )
      .get(OPERATOR_TASK, nowSeconds);
    return typeof row?.at === "number" ? row.at : null;
  } finally {
    connection.close();
  }
}

export interface OperatorSendOutcome {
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
        `SELECT a.status, a.why, e.state, e.why AS effect_why FROM approval a
         LEFT JOIN effect e ON e.approval_id = a.id
         WHERE a.id = ? ORDER BY e.updated_at DESC LIMIT 1`,
      )
      .get(approvalId);
    if (!row) return null;
    return {
      approval: text(row.status),
      approvalWhy: text(row.why),
      effect: isString(row.state) ? row.state : null,
      effectWhy: text(row.effect_why),
    };
  } finally {
    connection.close();
  }
}
