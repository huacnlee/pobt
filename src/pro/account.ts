// The POBT Pro account: registering and signing in by email and password, and who is signed in and whether they have
// Pro, which POBT Pro asks at its start and when its features open. The server is the worker of the private
// repository's `worker/` (config.ts's PRO_SERVER).
//
// Kept in the app's Storage (NSH has no secure store, a keychain, for apps yet): the session token, never the
// password, and the account as the server last confirmed it. That answer is reused for 10 minutes, and while the
// server cannot be reached it stands for 3 days: a Pro account keeps Pro offline that long. A session is revocable:
// signing out, a password change elsewhere, or the admin console ends it.

import { computed, signal, Storage } from "nsh";
import { PRO_SERVER } from "./config";

/** Who is signed in. */
export interface Me {
  email: string;
  pro: boolean;
  /** When Pro ends, seconds since 1970; null: no end. */
  proExpires: number | null;
  admin: boolean;
}

/** Why a call failed: the input (`invalid_email`; `invalid_password`: not 8 to 128 characters), the account
 * (`email_taken` on registering; `invalid_credentials`: a wrong email or password, said alike), too many tries
 * (`rate_limited`: wait), the session (`signed_out`), or the way there (`network`, `server`). */
export type ProErrorCode =
  | "invalid_email"
  | "invalid_password"
  | "email_taken"
  | "invalid_credentials"
  | "rate_limited"
  | "signed_out"
  | "network"
  | "server";

export class ProError extends Error {
  constructor(readonly code: ProErrorCode) {
    super(code);
    this.name = "ProError";
  }
}

/** How long a confirmed answer is used before the server is asked again, and how long it stands offline. */
export const FRESH_MS = 10 * 60 * 1000;
export const OFFLINE_GRACE_MS = 3 * 24 * 3600 * 1000;

const SESSION = "pro.session";
const PASSWORD_MIN = 8;
const PASSWORD_MAX = 128;

/** The server's error codes, as the app's. */
const ERRORS: Record<string, ProErrorCode> = {
  invalid_email: "invalid_email",
  invalid_password: "invalid_password",
  email_taken: "email_taken",
  invalid_credentials: "invalid_credentials",
  rate_limited: "rate_limited",
};

/** The account signed in, as last confirmed; null when signed out or not yet known. */
export const account = signal<Me | null>(null);
/** Whether the account signed in has Pro. */
export const isPro = computed(() => account()?.pro === true);

/** The session kept: its token, and the account as the server last confirmed it, and when (ms since 1970). */
interface Kept {
  token: string;
  me: Me | null;
  at: number;
}

let kept: Kept | null | undefined;

async function read(): Promise<Kept | null> {
  if (kept !== undefined) return kept;
  const raw = await Storage.getItem(SESSION).catch(() => null);
  try {
    const v = raw ? JSON.parse(raw) : null;
    kept = v && typeof v.token === "string" && v.token ? { token: v.token, me: v.me ?? null, at: Number(v.at) || 0 } : null;
  } catch {
    kept = null;
  }
  return kept;
}

async function keep(next: Kept | null): Promise<void> {
  kept = next;
  account.set(next?.me ?? null);
  if (next) await Storage.setItem(SESSION, JSON.stringify(next)).catch(() => {});
  else await Storage.removeItem(SESSION).catch(() => {});
}

async function call(path: string, init: { method?: string; body?: unknown; token?: string | null } = {}): Promise<any> {
  const headers: Record<string, string> = { accept: "application/json" };
  if (init.body !== undefined) headers["content-type"] = "application/json";
  if (init.token) headers.authorization = `Bearer ${init.token}`;
  let res: Response;
  try {
    res = await fetch(PRO_SERVER + path, {
      method: init.method ?? "GET",
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw new ProError("network");
  }
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data;
  const code = ERRORS[data?.error];
  if (code) throw new ProError(code);
  if (res.status === 401) throw new ProError("signed_out");
  throw new ProError("server");
}

const validLength = (password: string) => {
  const n = [...password].length;
  return n >= PASSWORD_MIN && n <= PASSWORD_MAX;
};

async function signedInAs(token: string): Promise<Me> {
  await keep({ token, me: null, at: 0 });
  return (await me(true))!;
}

/** Creates an account and signs in to it. Pro comes from the admin's list, by email, not from registering. */
export async function register(email: string, password: string): Promise<Me> {
  const address = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) throw new ProError("invalid_email");
  if (!validLength(password)) throw new ProError("invalid_password");
  const { token } = await call("/auth/register", { method: "POST", body: { email: address, password } });
  return signedInAs(token);
}

/** Signs in. A wrong address or password rejects with `invalid_credentials`, too many tries with `rate_limited`. */
export async function login(email: string, password: string): Promise<Me> {
  const address = email.trim().toLowerCase();
  if (!address || !password) throw new ProError("invalid_credentials");
  const { token } = await call("/auth/login", { method: "POST", body: { email: address, password } });
  return signedInAs(token);
}

/** Changes the password, given the current one: the account's other sessions end, this one stays. */
export async function changePassword(current: string, next: string): Promise<void> {
  const session = await read();
  if (!session) throw new ProError("signed_out");
  if (!validLength(next)) throw new ProError("invalid_password");
  try {
    await call("/auth/password", { method: "POST", body: { old: current, new: next }, token: session.token });
  } catch (e) {
    if (e instanceof ProError && e.code === "signed_out") await keep(null);
    throw e;
  }
}

/** Signs out: the session ends on the server (when it can be reached) and is forgotten here. */
export async function signOut(): Promise<void> {
  const session = await read();
  await keep(null);
  if (session) await call("/auth/signout", { method: "POST", token: session.token }).catch(() => {});
}

/** Whether a session is kept (it may have been revoked since: `me()` says). */
export const signedIn = async () => (await read()) !== null;

/** The account as confirmed `at`, with Pro that has ended since taken away. */
const asOf = (m: Me): Me => (m.pro && m.proExpires !== null && m.proExpires * 1000 <= Date.now() ? { ...m, pro: false } : m);

/**
 * The account signed in, null when signed out. The server is asked when the last answer is over 10 minutes old (or
 * with `refresh`); a session it no longer takes is forgotten (null). When it cannot be reached, the last answer
 * stands for 3 days; after that this rejects with `network` or `server`.
 */
export async function me(refresh = false): Promise<Me | null> {
  const session = await read();
  if (!session) return null;
  const age = Date.now() - session.at;
  if (!refresh && session.me && age < FRESH_MS) {
    account.set(asOf(session.me));
    return asOf(session.me);
  }
  try {
    const m: Me = await call("/me", { token: session.token });
    if (kept?.token === session.token) await keep({ token: session.token, me: m, at: Date.now() });
    return m;
  } catch (e) {
    if (e instanceof ProError && e.code === "signed_out") {
      await keep(null);
      return null;
    }
    if (session.me && age < OFFLINE_GRACE_MS) {
      account.set(asOf(session.me));
      return asOf(session.me);
    }
    throw e;
  }
}
