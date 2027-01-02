import { isDynamicRecord, isString } from "@dani-dex/contracts/runtime-values";

const ACCOUNT = /^[A-Za-z0-9_-]{1,128}$/;

/** Keep the bearer and its workspace together, including on a 401 retry. */
export interface ChatCredentials {
  token: string;
  accountId: string | null;
}

const accountId = (value: unknown): string | null => (isString(value) && ACCOUNT.test(value) ? value : null);

/** Routing hint only. OpenAI authenticates the bearer and decides access. */
function workspace(jwt: unknown): string | null {
  const parts = isString(jwt) ? jwt.split(".") : [];
  if (parts.length !== 3) return null;
  try {
    const payload: unknown = JSON.parse(atob((parts[1] ?? "").replaceAll("-", "+").replaceAll("_", "/")));
    const auth = isDynamicRecord(payload) ? payload["https://api.openai.com/auth"] : null;
    return isDynamicRecord(auth) ? accountId(auth.chatgpt_account_id) : null;
  } catch {
    return null;
  }
}

function token(body: Record<string, unknown>): string {
  if (!isString(body.access_token)) throw new Error("No access token");
  return body.access_token;
}

export function storedCredentials(session: Record<string, unknown>): ChatCredentials {
  const access = token(session);
  // Older encrypted sessions only saved the access and refresh tokens.
  return { token: access, accountId: accountId(session.account_id) ?? workspace(access) };
}

export function exchangedCredentials(
  result: Record<string, unknown>,
  refreshing: ChatCredentials | null = null,
): ChatCredentials {
  const access = token(result);
  const account = workspace(access) ?? workspace(result.id_token);
  // A fresh browser login must never inherit the last workspace.
  return { token: access, accountId: account ?? refreshing?.accountId ?? null };
}
