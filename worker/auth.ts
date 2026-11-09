import type { AuthSession, User } from "../shared/types.ts";
import { HttpError, text } from "./http.ts";

export type Database = Pick<D1Database, "prepare" | "batch">;
export interface Identity {
  user: User;
  rememberDevice: boolean;
  tokenHash: string;
}
interface SessionRow extends User {
  rememberDevice: number;
  tokenHash: string;
}
interface AccountRow extends User {
  passwordHash: string;
}

const encoder = new TextEncoder();
const COOKIE = "budgetly_session";
const DAY = 24 * 60 * 60;
const YEAR = 365 * DAY;
const PASSWORD_ITERATIONS = 600_000;

export function randomToken(): string {
  return base64(crypto.getRandomValues(new Uint8Array(32)));
}

function base64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function unbase64(value: string): Uint8Array {
  const decoded = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(decoded, (character) => character.charCodeAt(0));
}

export async function digest(value: string): Promise<string> {
  return base64(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", encoder.encode(value)),
    ),
  );
}

async function derive(password: string, salt: Uint8Array): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  return new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        hash: "SHA-256",
        salt: salt as BufferSource,
        iterations: PASSWORD_ITERATIONS,
      },
      key,
      256,
    ),
  );
}

async function passwordHash(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const result = await derive(password, salt);
  return `pbkdf2-sha256$${PASSWORD_ITERATIONS}$${base64(salt)}$${base64(result)}`;
}

async function verifyPassword(
  password: string,
  encoded: string,
): Promise<boolean> {
  const [algorithm, count, salt, expected] = encoded.split("$");
  if (
    algorithm !== "pbkdf2-sha256" ||
    Number(count) !== PASSWORD_ITERATIONS ||
    !salt ||
    !expected
  )
    return false;
  const actual = await derive(password, unbase64(salt));
  const wanted = unbase64(expected);
  let difference = actual.length ^ wanted.length;
  for (let i = 0; i < actual.length; i++)
    difference |= actual[i] ^ (wanted[i] ?? 0);
  return difference === 0;
}

function sessionCookie(
  request: Request,
  token: string,
  remember: boolean,
): string {
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax${new URL(request.url).protocol === "https:" ? "; Secure" : ""}${remember ? `; Max-Age=${YEAR}` : ""}`;
}

export function clearCookie(request: Request): string {
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${new URL(request.url).protocol === "https:" ? "; Secure" : ""}`;
}

function cookieToken(request: Request): string | null {
  const value = request.headers
    .get("Cookie")
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1);
  return value && /^[A-Za-z0-9_-]{43}$/.test(value) ? value : null;
}

export async function authenticate(
  db: Database,
  request: Request,
): Promise<Identity> {
  const token = cookieToken(request);
  if (!token) throw new HttpError(401, "Sign in to continue.");
  const tokenHash = await digest(token);
  const row = await db
    .prepare(
      `SELECT u.id, u.name, u.email, s.remember_device AS rememberDevice,
    s.token_hash AS tokenHash FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ?`,
    )
    .bind(tokenHash, Math.floor(Date.now() / 1000))
    .first<SessionRow>();
  if (!row)
    throw new HttpError(401, "Your session has expired. Please sign in again.");
  return {
    user: { id: row.id, name: row.name, email: row.email },
    rememberDevice: row.rememberDevice === 1,
    tokenHash: row.tokenHash,
  };
}

export function authSession(identity: Identity): AuthSession {
  return { user: identity.user, rememberDevice: identity.rememberDevice };
}

function credentials(input: Record<string, unknown>): {
  email: string;
  password: string;
  remember: boolean;
} {
  const email = text(input.email, "Email", 254, 3).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new HttpError(400, "Enter a valid email address.");
  if (
    typeof input.password !== "string" ||
    input.password.length < 10 ||
    input.password.length > 128
  ) {
    throw new HttpError(400, "Your password must contain 10–128 characters.");
  }
  if (typeof input.rememberDevice !== "boolean")
    throw new HttpError(400, "Choose whether to remember this device.");
  return { email, password: input.password, remember: input.rememberDevice };
}

async function throttle(
  db: Database,
  request: Request,
  email: string,
): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  const window = Math.floor(now / 900) * 900;
  const [ipKey, accountKey] = await Promise.all([
    digest(`ip:${request.headers.get("CF-Connecting-IP") ?? "local"}`),
    digest(`email:${email}`),
  ]);
  const increment = (key: string) =>
    db
      .prepare(
        `INSERT INTO auth_attempts (key, window_start, attempts) VALUES (?, ?, 1)
    ON CONFLICT(key, window_start) DO UPDATE SET attempts = attempts + 1 RETURNING attempts`,
      )
      .bind(key, window);
  const results = await db.batch<{ attempts: number }>([
    increment(ipKey),
    increment(accountKey),
    db
      .prepare("DELETE FROM auth_attempts WHERE window_start < ?")
      .bind(window - 900),
    db.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(now),
  ]);
  if (
    (results[0].results[0]?.attempts ?? 31) > 30 ||
    (results[1].results[0]?.attempts ?? 11) > 10
  ) {
    throw new HttpError(
      429,
      "Too many sign-in attempts. Please try again in 15 minutes.",
    );
  }
}

export async function register(
  db: Database,
  request: Request,
  input: Record<string, unknown>,
): Promise<{ session: AuthSession; cookie: string }> {
  const { email, password, remember } = credentials(input);
  const name = text(input.name, "Name", 80, 1);
  await throttle(db, request, email);
  const existing = await db
    .prepare("SELECT id FROM users WHERE email = ?")
    .bind(email)
    .first();
  if (existing)
    throw new HttpError(
      409,
      "An account with this email already exists. Sign in instead.",
    );
  const hash = await passwordHash(password);
  const user: User = { id: crypto.randomUUID(), name, email };
  const token = randomToken();
  const now = Math.floor(Date.now() / 1000);
  try {
    await db.batch([
      db
        .prepare(
          "INSERT INTO users (id, name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)",
        )
        .bind(user.id, name, email, hash, new Date().toISOString()),
      db
        .prepare(
          "INSERT INTO sessions (token_hash, user_id, remember_device, expires_at, created_at) VALUES (?, ?, ?, ?, ?)",
        )
        .bind(
          await digest(token),
          user.id,
          remember ? 1 : 0,
          now + (remember ? YEAR : DAY),
          now,
        ),
    ]);
  } catch (error) {
    if (
      error instanceof Error &&
      /UNIQUE constraint failed: users.email/.test(error.message)
    ) {
      throw new HttpError(
        409,
        "An account with this email already exists. Sign in instead.",
      );
    }
    throw error;
  }
  return {
    session: { user, rememberDevice: remember },
    cookie: sessionCookie(request, token, remember),
  };
}

export async function login(
  db: Database,
  request: Request,
  input: Record<string, unknown>,
): Promise<{ session: AuthSession; cookie: string }> {
  const { email, password, remember } = credentials(input);
  await throttle(db, request, email);
  const user = await db
    .prepare(
      "SELECT id, name, email, password_hash AS passwordHash FROM users WHERE email = ?",
    )
    .bind(email)
    .first<AccountRow>();
  if (!user) {
    // Use the same password work for unknown accounts; never shortcut a negative lookup.
    await passwordHash(password);
    throw new HttpError(401, "Email or password is incorrect.");
  }
  if (!(await verifyPassword(password, user.passwordHash)))
    throw new HttpError(401, "Email or password is incorrect.");
  const token = randomToken();
  const now = Math.floor(Date.now() / 1000);
  await db
    .prepare(
      "INSERT INTO sessions (token_hash, user_id, remember_device, expires_at, created_at) VALUES (?, ?, ?, ?, ?)",
    )
    .bind(
      await digest(token),
      user.id,
      remember ? 1 : 0,
      now + (remember ? YEAR : DAY),
      now,
    )
    .run();
  return {
    session: {
      user: { id: user.id, name: user.name, email: user.email },
      rememberDevice: remember,
    },
    cookie: sessionCookie(request, token, remember),
  };
}

export async function renew(
  db: Database,
  request: Request,
  identity: Identity,
  remember: unknown,
): Promise<{ session: AuthSession; cookie: string }> {
  if (typeof remember !== "boolean")
    throw new HttpError(400, "Choose whether to remember this device.");
  const token = randomToken();
  const now = Math.floor(Date.now() / 1000);
  const results = await db.batch([
    db
      .prepare(
        `INSERT INTO sessions (token_hash, user_id, remember_device, expires_at, created_at)
      SELECT ?, user_id, ?, ?, ? FROM sessions WHERE token_hash = ? AND expires_at > ?`,
      )
      .bind(
        await digest(token),
        remember ? 1 : 0,
        now + (remember ? YEAR : DAY),
        now,
        identity.tokenHash,
        now,
      ),
    db
      .prepare("DELETE FROM sessions WHERE token_hash = ?")
      .bind(identity.tokenHash),
  ]);
  if (!results[0].meta.changes)
    throw new HttpError(401, "Your session has expired. Please sign in again.");
  return {
    session: { user: identity.user, rememberDevice: remember },
    cookie: sessionCookie(request, token, remember),
  };
}

export async function logout(db: Database, request: Request): Promise<string> {
  const token = cookieToken(request);
  if (token)
    await db
      .prepare("DELETE FROM sessions WHERE token_hash = ?")
      .bind(await digest(token))
      .run();
  return clearCookie(request);
}
