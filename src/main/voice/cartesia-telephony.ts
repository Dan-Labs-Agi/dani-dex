import { Effect, Schema } from "effect";
import { z } from "zod";
import { readLimitedBody } from "../../backend/lib/limited-body";

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

const API = "https://api.cartesia.ai/agents/calls/batches";
const API_VERSION = "2026-08-14";
const TIMEOUT_MS = 20_000;
const MAX_RESPONSE_BYTES = 256 * 1024;
const identifier = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/u);
const callRequest = z.strictObject({
  phoneNumber: z.string().regex(/^\+[1-9]\d{6,14}$/u),
  goal: z.string().trim().min(1).max(2_000),
  approved: z.literal(true),
});
const batchResponse = z.object({
  id: identifier,
  status: z.enum(["pending", "in_progress", "completed", "failed", "cancelled"]),
  total_calls_finished: z.number().int().nonnegative(),
  recipients: z
    .array(
      z.object({
        status: z.string().max(80),
        agent_call_id: identifier.nullish(),
        end_reason: z.string().max(80).nullish(),
      }),
    )
    .max(1)
    .optional(),
});

export type CartesiaCallRequest = z.infer<typeof callRequest>;
export type CartesiaCallBatch = z.infer<typeof batchResponse>;

export interface CartesiaTelephonyCredentials {
  apiKey: string;
  agentId: string;
  fromNumberId: string;
}

export class CartesiaTelephonyError extends Schema.TaggedError<CartesiaTelephonyError>()("CartesiaTelephonyError", {
  code: Schema.Literals([
    "invalid_request",
    "not_configured",
    "transport_failure",
    "provider_rejected",
    "invalid_response",
  ]),
}) {}

export function queueCartesiaCall(
  credentials: CartesiaTelephonyCredentials,
  request: CartesiaCallRequest,
  fetcher: Fetcher = fetch,
): Effect.Effect<CartesiaCallBatch, CartesiaTelephonyError> {
  if (!validCredentials(credentials)) return Effect.fail(new CartesiaTelephonyError({ code: "not_configured" }));
  const parsed = callRequest.safeParse(request);
  if (!parsed.success) return Effect.fail(new CartesiaTelephonyError({ code: "invalid_request" }));
  return exchange(
    credentials.apiKey,
    API,
    {
      method: "POST",
      body: JSON.stringify({
        name: "Dani Dex call",
        agent_id: credentials.agentId,
        from_number_id: credentials.fromNumberId,
        recipients: [{ to_number: parsed.data.phoneNumber, dynamic_variables: { call_goal: parsed.data.goal } }],
        target_concurrency_limit: 1,
        ringing_timeout_seconds: 30,
        max_call_duration_minutes: 5,
      }),
    },
    fetcher,
  );
}

export function getCartesiaCallBatch(
  credentials: CartesiaTelephonyCredentials,
  batchId: string,
  fetcher: Fetcher = fetch,
): Effect.Effect<CartesiaCallBatch, CartesiaTelephonyError> {
  if (!validCredentials(credentials)) return Effect.fail(new CartesiaTelephonyError({ code: "not_configured" }));
  if (!identifier.safeParse(batchId).success)
    return Effect.fail(new CartesiaTelephonyError({ code: "invalid_request" }));
  return exchange(credentials.apiKey, `${API}/${batchId}`, { method: "GET" }, fetcher);
}

function validCredentials(credentials: CartesiaTelephonyCredentials): boolean {
  return Boolean(
    credentials.apiKey.trim() &&
      identifier.safeParse(credentials.agentId).success &&
      identifier.safeParse(credentials.fromNumberId).success,
  );
}

function exchange(apiKey: string, url: string, init: RequestInit, fetcher: Fetcher) {
  return Effect.gen(function* () {
    const response = yield* Effect.tryPromise({
      try: (signal) =>
        fetcher(url, {
          ...init,
          redirect: "error",
          signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
          headers: { "X-API-Key": apiKey, "Cartesia-Version": API_VERSION, "Content-Type": "application/json" },
        }),
      catch: () => new CartesiaTelephonyError({ code: "transport_failure" }),
    });
    if (!response.ok) {
      yield* Effect.promise(() => response.body?.cancel().catch(() => undefined) ?? Promise.resolve());
      return yield* new CartesiaTelephonyError({ code: "provider_rejected" });
    }
    const body = yield* readLimitedBody(
      response,
      MAX_RESPONSE_BYTES,
      () => new CartesiaTelephonyError({ code: "invalid_response" }),
    );
    const parsed = yield* Effect.try({
      try: () => batchResponse.parse(JSON.parse(body.toString("utf8"))),
      catch: () => new CartesiaTelephonyError({ code: "invalid_response" }),
    });
    return parsed;
  });
}
