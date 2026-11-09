import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { after, before, test } from "node:test";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { unstable_splitSqlQuery } from "wrangler";
import type { AuthSession, TripDetail, TripSummary } from "../shared/types.ts";

const origin = "https://budgetly.test";
let runtime: Miniflare;

before(async () => {
  runtime = new Miniflare(convertV4MiniflareOptions({
    // Local workerd has no PBKDF2 cap; model Cloudflare's production limit.
    modules: [
      {
        type: "ESModule",
        path: "production-runtime.mjs",
        contents: `
          import app from "./app.mjs";
          const deriveBits = crypto.subtle.deriveBits.bind(crypto.subtle);
          crypto.subtle.deriveBits = (algorithm, key, length) => {
            if (algorithm.name === "PBKDF2" && algorithm.iterations > 100_000) {
              return Promise.reject(new DOMException(
                "PBKDF2 iteration counts above 100000 are not supported.",
                "NotSupportedError",
              ));
            }
            return deriveBits(algorithm, key, length);
          };
          export default app;
        `,
      },
      {
        type: "ESModule",
        path: "app.mjs",
        contents: await readFile(new URL("../dist/worker/index.js", import.meta.url), "utf8"),
      },
    ],
    compatibilityDate: "2026-11-09",
    d1Databases: { DB: "budgetly-api-tests" },
  }));
  const database = await runtime.getD1Database("DB");
  const directory = new URL("../migrations/", import.meta.url);
  const migrations = (await readdir(directory)).filter(file => file.endsWith(".sql")).sort();
  for (const migration of migrations) {
    const sql = await readFile(new URL(migration, directory), "utf8");
    await database.batch(unstable_splitSqlQuery(sql).map(statement => database.prepare(statement)));
  }
});
after(async () => { await runtime?.dispose(); });

async function request<T>(path: string, method = "GET", input?: unknown, cookie?: string) {
  const response = await runtime.dispatchFetch(`${origin}/api${path}`, {
    method,
    headers: {
      ...(method === "GET" ? {} : { Origin: origin }),
      ...(input === undefined ? {} : { "Content-Type": "application/json" }),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: input === undefined ? undefined : JSON.stringify(input),
  });
  return { response, data: await response.json() as T };
}

async function account(name: string, rememberDevice = false) {
  const email = `${name.toLowerCase().replaceAll(" ", ".")}@example.com`;
  const result = await request<AuthSession>("/auth/register", "POST", {
    name, email, password: "A good trip password!", rememberDevice,
  });
  assert.equal(result.response.status, 201);
  return {
    cookie: result.response.headers.get("Set-Cookie")!.split(";")[0],
    header: result.response.headers.get("Set-Cookie")!,
    email,
    session: result.data,
  };
}

async function createTrip(cookie: string) {
  const result = await request<TripDetail>("/trips", "POST", {
    name: "Paris together", destination: "Paris, France", currency: "EUR",
    startDate: "", endDate: "", budgetCents: 100_000,
  }, cookie);
  assert.equal(result.response.status, 201);
  return result.data;
}

test("device consent rotates tokens; session-only, persistent, and logout cookies work over HTTPS", async () => {
  const user = await account("Consent Traveler");
  assert.equal(user.session.rememberDevice, false);
  assert.match(user.header, /HttpOnly/);
  assert.match(user.header, /SameSite=Lax/);
  assert.match(user.header, /Secure/);
  assert.doesNotMatch(user.header, /Max-Age|Expires/i);

  const persistent = await request<AuthSession>("/session", "PATCH", { rememberDevice: true }, user.cookie);
  const persistentHeader = persistent.response.headers.get("Set-Cookie")!;
  const persistentCookie = persistentHeader.split(";")[0];
  assert.equal(persistent.data.rememberDevice, true);
  assert.match(persistentHeader, /Max-Age=31536000/);
  assert.equal((await request("/session", "GET", undefined, user.cookie)).response.status, 401);

  const revoked = await request<AuthSession>("/session", "PATCH", { rememberDevice: false }, persistentCookie);
  const revokedHeader = revoked.response.headers.get("Set-Cookie")!;
  const revokedCookie = revokedHeader.split(";")[0];
  assert.equal(revoked.data.rememberDevice, false);
  assert.doesNotMatch(revokedHeader, /Max-Age|Expires/i);
  assert.equal((await request("/session", "GET", undefined, persistentCookie)).response.status, 401);
  assert.equal((await request("/session", "GET", undefined, revokedCookie)).response.status, 200);

  const logout = await request("/auth/logout", "POST", {}, revokedCookie);
  assert.match(logout.response.headers.get("Set-Cookie")!, /Max-Age=0/);
  assert.equal((await request("/session", "GET", undefined, revokedCookie)).response.status, 401);
  const login = await request<AuthSession>("/auth/login", "POST", {
    email: user.email, password: "A good trip password!", rememberDevice: true,
  });
  assert.equal(login.response.status, 200);
  assert.equal(login.data.user.id, user.session.user.id);
  assert.match(login.response.headers.get("Set-Cookie")!, /Max-Age=31536000/);
});

test("unequal multi-payer expenses, partial repayments, private member claims, and currency preservation", async () => {
  const owner = await account("Dinner Owner");
  const friend = await account("Dinner Friend");
  let detail = await createTrip(owner.cookie);
  const base = `/trips/${detail.trip.id}`;
  detail = (await request<TripDetail>(`${base}/members`, "POST", { name: "Dinner Friend" }, owner.cookie)).data;
  const ownerId = detail.currentMemberId;
  const friendId = detail.members.find(member => member.userId === null)!.id;
  const expense = {
    title: "Different dinner orders", totalCents: 9_000, category: "food", date: "2026-11-09", notes: "",
    payments: [{ memberId: ownerId, amountCents: 6_000 }, { memberId: friendId, amountCents: 3_000 }],
    shares: [{ memberId: ownerId, amountCents: 2_400 }, { memberId: friendId, amountCents: 6_600 }],
  };
  assert.equal((await request(base, "GET")).response.status, 401);
  assert.equal((await request(base, "GET", undefined, friend.cookie)).response.status, 404);
  const invalid = await request(`${base}/expenses`, "POST", { ...expense, totalCents: 9_001 }, owner.cookie);
  assert.equal(invalid.response.status, 400);
  const invalidMember = await request(`${base}/expenses`, "POST", {
    ...expense, payments: [{ memberId: "another-trip-member", amountCents: 9_000 }],
  }, owner.cookie);
  assert.equal(invalidMember.response.status, 400);
  const saved = await request<TripDetail>(`${base}/expenses`, "POST", expense, owner.cookie);
  assert.equal(saved.response.status, 201);
  assert.equal(saved.data.expenses.length, 1);
  assert.equal((await request<TripSummary[]>("/trips", "GET", undefined, owner.cookie)).data[0].balanceCents, 3_600);

  const repayment = await request<TripDetail>(`${base}/settlements`, "POST", {
    fromMemberId: friendId, toMemberId: ownerId, amountCents: 1_000, date: "2026-11-09", notes: "Cash",
  }, owner.cookie);
  assert.equal(repayment.response.status, 201);
  const summaries = await request<TripSummary[]>("/trips", "GET", undefined, owner.cookie);
  assert.equal(summaries.data[0].balanceCents, 2_600);

  const invite = await request<{ token: string }>(`${base}/invite`, "GET", undefined, owner.cookie);
  const joined = await request<TripDetail>(`/invites/${invite.data.token}/join`, "POST", { memberId: friendId }, friend.cookie);
  assert.equal(joined.response.status, 200);
  assert.equal(joined.data.currentMemberId, friendId);
  assert.equal(joined.data.members.length, 2);
  assert.deepEqual(joined.data.expenses[0].shares, saved.data.expenses[0].shares);
  assert.equal((await request<TripSummary[]>("/trips", "GET", undefined, friend.cookie)).data[0].balanceCents, -2_600);
  const currencyChange = await request(base, "PATCH", { ...detail.trip, currency: "USD" }, owner.cookie);
  assert.equal(currencyChange.response.status, 400);
  assert.equal((await request<TripDetail>(base, "GET", undefined, owner.cookie)).data.trip.currency, "EUR");

  const repaymentId = repayment.data.settlements[0].id;
  assert.equal((await request(`${base}/settlements/${repaymentId}`, "DELETE", undefined, owner.cookie)).response.status, 200);
  assert.equal((await request<TripSummary[]>("/trips", "GET", undefined, owner.cookie)).data[0].balanceCents, 3_600);
});

test("simultaneous expense edits reject one writer without replacing the winner's allocations", async () => {
  const owner = await account("Concurrent Traveler");
  const detail = await createTrip(owner.cookie);
  const base = `/trips/${detail.trip.id}`;
  const input = {
    title: "Original", totalCents: 100, category: "other", date: "2026-11-09", notes: "",
    payments: [{ memberId: detail.currentMemberId, amountCents: 100 }],
    shares: [{ memberId: detail.currentMemberId, amountCents: 100 }],
  };
  const created = await request<TripDetail>(`${base}/expenses`, "POST", input, owner.cookie);
  const expense = created.data.expenses[0];
  const editors = [200, 300].map(totalCents => ({
    ...input, totalCents, version: expense.version,
    payments: [{ memberId: detail.currentMemberId, amountCents: totalCents }],
    shares: [{ memberId: detail.currentMemberId, amountCents: totalCents }],
  }));
  const results = await Promise.all(editors.map(edit =>
    request<TripDetail>(`${base}/expenses/${expense.id}`, "PUT", edit, owner.cookie),
  ));
  assert.deepEqual(results.map(result => result.response.status).sort(), [200, 409]);
  const winner = results.findIndex(result => result.response.status === 200);
  const current = (await request<TripDetail>(base, "GET", undefined, owner.cookie)).data.expenses[0];
  assert.equal(current.totalCents, editors[winner].totalCents);
  assert.deepEqual(current.payments, editors[winner].payments);
  assert.deepEqual(current.shares, editors[winner].shares);
  assert.equal(current.version, expense.version + 1);
  const removed = await request<TripDetail>(`${base}/expenses/${expense.id}`, "DELETE", undefined, owner.cookie);
  assert.deepEqual(removed.data.expenses, []);
  const summaries = await request<TripSummary[]>("/trips", "GET", undefined, owner.cookie);
  assert.equal(summaries.data[0].totalCents, 0);
  assert.equal(summaries.data[0].balanceCents, 0);
});
