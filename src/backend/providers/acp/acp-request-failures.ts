import { RequestError } from "@agentclientprotocol/sdk";
import { type CauseCode, classifyFailure, httpStatusCause, structuredCause } from "@dani-dex/telemetry";
import { classifyUserError } from "@dani-dex/user-errors";
import { isRecord } from "../../protocol";
import { AgentProcessExitError } from "../agent-client";
import type { AcpFlavor } from "./acp-flavor";

export function isSessionNotFound(error: unknown, sessionId: string, flavor: AcpFlavor): boolean {
  if (!(error instanceof RequestError)) return false;
  const flavored = flavor.sessionNotFound?.(error, sessionId) ?? null;
  if (flavored !== null) return flavored;
  if (error.code !== -32002) return false;
  const data = isRecord(error.data) ? error.data : undefined;
  return data?.sessionId === sessionId || data?.uri === sessionId || error.message.includes(sessionId);
}

const DAMAGED_SESSION_STORE =
  /\bdatabase disk image is malformed\b|\bfile is not a database\b|\bdatabase (?:is )?corrupt/iu;

export function isUnloadableSession(error: unknown): boolean {
  return error instanceof RequestError && error.code === -32603 && DAMAGED_SESSION_STORE.test(failureText(error));
}

export function failureDetail(error: RequestError): string | null {
  const data = error.data;
  const detail =
    typeof data === "string"
      ? data
      : isRecord(data)
        ? (data.details ?? data.detail ?? data.message ?? data.error)
        : undefined;
  return typeof detail === "string" && detail ? detail : null;
}

export function acpFailureCause(error: unknown, flavor: AcpFlavor, sentence: string, answer: string): CauseCode {
  if (error instanceof RequestError) return acpRequestCause(error, flavor, sentence, answer);
  const flavored = flavor.failureCause?.(error, answer) ?? null;
  if (flavored) return flavored;
  if (error === "max_tokens" || error === "max_turn_requests") return "turn_limit";
  if (error === "refusal") return "content_blocked";
  const cause = textCause(classifyFailure(error), sentence);
  return cause === "unknown" && error instanceof AgentProcessExitError ? "provider_exited" : cause;
}

function acpRequestCause(error: RequestError, flavor: AcpFlavor, sentence: string, answer: string): CauseCode {
  if (error.code === -32000) return "authentication";
  const status = dataHttpStatus(error.data);
  const structured = flavor.failureCause?.(error, answer) ?? (status === null ? null : httpStatusCause(status));
  const cause = structuredCause(structured, textCause(classifyFailure(failureText(error)), sentence));
  if (cause !== "unknown") return cause;
  if (error.code === -32600 || error.code === -32601 || error.code === -32602) return "invalid_request";
  if (error.code === -32002) return "not_found";
  return error.code === -32603 ? "provider_internal_error" : "unknown";
}

function textCause(raw: CauseCode, sentence: string): CauseCode {
  return raw === "unknown" ? classifyFailure(sentence) : raw;
}

function dataHttpStatus(data: unknown): number | null {
  if (!isRecord(data)) return null;
  for (const key of ["http_status", "httpStatus", "statusCode", "status"]) {
    const value = data[key];
    if (typeof value === "number" && Number.isInteger(value)) return value;
    if (typeof value === "string" && /^\d{1,3}$/u.test(value)) return Number(value);
  }
  return null;
}

export function failureText(error: unknown): string {
  if (!(error instanceof RequestError)) return String(error);
  const detail = failureDetail(error);
  return detail && !error.message.includes(detail) ? `${String(error)}: ${detail}` : String(error);
}

export function isAuthenticationError(error: unknown): boolean {
  if (error instanceof RequestError && error.code === -32000) return true;
  const text = failureText(error);
  return classifyUserError(text) === "auth" || /\bAPI key not valid\b|\bAPI_KEY_INVALID\b/u.test(text);
}
