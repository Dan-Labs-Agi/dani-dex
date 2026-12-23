import { APP_LANGUAGES, type AppLanguage } from "./app-language";
import { INPUT_LIMITS } from "./input-limits";

export interface GoogleLoginProfile {
  name: string | null;
  givenName: string | null;
  familyName: string | null;
  avatarUrl: string | null;
  locale: string | null;
  organizationDomain: string | null;
}

const CONSUMER_EMAIL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "msn.com",
  "yahoo.com",
  "ymail.com",
  "icloud.com",
  "me.com",
  "mac.com",
  "proton.me",
  "protonmail.com",
  "aol.com",
  "zoho.com",
  "fastmail.com",
  "gmx.com",
  "gmx.net",
  "yandex.com",
  "yandex.ru",
  "mail.com",
]);

const RESERVED_EMAIL_DOMAINS = new Set(["example.com", "example.org", "example.net", "localhost", "invalid", "test"]);

function isReservedEmailDomain(domain: string): boolean {
  return (
    RESERVED_EMAIL_DOMAINS.has(domain) ||
    domain.endsWith(".example") ||
    domain.endsWith(".invalid") ||
    domain.endsWith(".localhost") ||
    domain.endsWith(".test")
  );
}

const GENERIC_LOCAL_PARTS = new Set([
  "admin",
  "administrator",
  "billing",
  "contact",
  "hello",
  "help",
  "info",
  "mail",
  "no-reply",
  "noreply",
  "office",
  "sales",
  "support",
  "team",
  "test",
  "user",
]);

const DOMAIN_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/u;
const LOCALE_PATTERN = /^[A-Za-z]{2,8}(?:[-_][A-Za-z0-9]{2,8})*$/u;
const MAX_AVATAR_URL_LENGTH = 2048;

function sanitizeText(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  let cleaned = "";
  for (const character of value) {
    const code = character.charCodeAt(0);
    cleaned += code >= 32 && code !== 127 ? character : " ";
  }
  const collapsed = cleaned.replace(/\s+/gu, " ").trim();
  if (!collapsed) return null;
  return collapsed.slice(0, maxLength);
}

function sanitizeAvatarUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_AVATAR_URL_LENGTH) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" || parsed.username !== "" || parsed.password !== "") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function sanitizeLocale(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 32 || !LOCALE_PATTERN.test(trimmed)) return null;
  return trimmed.replace(/_/gu, "-");
}

function normalizeDomain(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  if (!normalized || normalized.length > 253 || !DOMAIN_PATTERN.test(normalized)) return null;
  return normalized;
}

export function inferOrganizationFromEmail(
  email: string | null | undefined,
  hostedDomain?: string | null,
): string | null {
  const explicit = normalizeDomain(hostedDomain);
  if (explicit && !CONSUMER_EMAIL_DOMAINS.has(explicit) && !isReservedEmailDomain(explicit)) return explicit;
  if (typeof email !== "string") return null;
  const at = email.lastIndexOf("@");
  if (at < 0) return null;
  const domain = normalizeDomain(email.slice(at + 1));
  if (!domain || CONSUMER_EMAIL_DOMAINS.has(domain) || isReservedEmailDomain(domain)) return null;
  return domain;
}

export function inferNameFromEmail(email: string): string | null {
  const at = email.indexOf("@");
  const domain = at >= 0 ? normalizeDomain(email.slice(at + 1)) : null;
  if (domain && isReservedEmailDomain(domain)) return null;
  const local = (at >= 0 ? email.slice(0, at) : email).trim().toLowerCase();
  const withoutPlus = local.split("+")[0] ?? "";
  if (!withoutPlus || GENERIC_LOCAL_PARTS.has(withoutPlus) || withoutPlus.startsWith("dani-dex-dev-")) return null;
  const parts = withoutPlus
    .split(/[._\-\s]+/u)
    .map((part) => part.replace(/\d+$/u, ""))
    .filter((part) => part.length > 0 && /[a-z]/u.test(part));
  if (parts.length === 0) return null;
  const formatted = parts
    .slice(0, 3)
    .map((part) => `${part[0]?.toUpperCase() ?? ""}${part.slice(1)}`)
    .join(" ");
  return formatted.slice(0, INPUT_LIMITS.accountName) || null;
}

export interface GoogleIdTokenClaims {
  name?: unknown;
  given_name?: unknown;
  family_name?: unknown;
  picture?: unknown;
  locale?: unknown;
  email?: unknown;
  hd?: unknown;
}

export function extractGoogleLoginProfile(claims: GoogleIdTokenClaims, email?: string | null): GoogleLoginProfile {
  const givenName = sanitizeText(claims.given_name, INPUT_LIMITS.accountName);
  const familyName = sanitizeText(claims.family_name, INPUT_LIMITS.accountName);
  const explicitName = sanitizeText(claims.name, INPUT_LIMITS.accountName);
  const combinedName = [givenName, familyName].filter(Boolean).join(" ").trim() || null;
  const name = explicitName ?? (combinedName ? combinedName.slice(0, INPUT_LIMITS.accountName) : null);
  const avatarUrl = sanitizeAvatarUrl(claims.picture);
  const locale = sanitizeLocale(claims.locale);
  const claimEmail = typeof claims.email === "string" ? claims.email : email;
  const organizationDomain = inferOrganizationFromEmail(claimEmail, typeof claims.hd === "string" ? claims.hd : null);
  return {
    name,
    givenName,
    familyName,
    avatarUrl,
    locale,
    organizationDomain,
  };
}

export function resolveAppLanguageFromLocale(locale: string | null | undefined): AppLanguage | null {
  if (!locale) return null;
  const base = locale.trim().toLowerCase().split(/[-_]/u)[0];
  if (!base || base === "system") return null;
  return APP_LANGUAGES.find((candidate) => candidate === base) ?? null;
}

function isSyntheticDevName(name: string, email: string): boolean {
  const at = email.lastIndexOf("@");
  const domain = at >= 0 ? normalizeDomain(email.slice(at + 1)) : null;
  if (!domain || !isReservedEmailDomain(domain)) return false;
  return /^(?:openbot|dani[- ]?dex)\s+dev\b/iu.test(name.trim());
}

export function onboardingSuggestedName(user: {
  name?: string | null;
  givenName?: string | null;
  familyName?: string | null;
  email: string;
}): string {
  const explicit = user.name?.trim();
  if (explicit && !isSyntheticDevName(explicit, user.email)) return explicit;
  const combined = [user.givenName?.trim(), user.familyName?.trim()].filter(Boolean).join(" ").trim();
  if (combined && !isSyntheticDevName(combined, user.email)) return combined;
  return inferNameFromEmail(user.email) ?? "";
}

export function onboardingGreetingName(user: {
  name?: string | null;
  givenName?: string | null;
  familyName?: string | null;
  email: string;
}): string | null {
  const given = user.givenName?.trim();
  if (given) return given;
  const suggested = onboardingSuggestedName(user);
  if (!suggested) return null;
  return suggested.split(/\s+/u)[0] ?? null;
}
