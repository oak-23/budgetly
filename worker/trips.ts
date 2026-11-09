import type {
  Expense,
  Member,
  Settlement,
  Trip,
  TripDetail,
  TripSummary,
} from "../shared/types.ts";
import type { Database, Identity } from "./auth.ts";
import type { Env } from "./http.ts";
import { HttpError } from "./http.ts";

export const TRIP_COLUMNS = `id, name, destination, currency, start_date AS startDate, end_date AS endDate,
  budget_cents AS budgetCents, created_by AS createdBy, created_at AS createdAt`;
export const MEMBER_COLUMNS =
  "id, trip_id AS tripId, user_id AS userId, name, created_at AS createdAt";

interface Snapshot {
  version: number;
  trip: Trip;
  members: Member[];
  expenses: Expense[];
  settlements: Settlement[];
}
interface Membership {
  memberId: string;
  version: number;
}
interface AllocationRow {
  expenseId: string;
  memberId: string;
  amountCents: number;
}

export async function membership(
  db: Database,
  tripId: string,
  userId: string,
): Promise<Membership> {
  const member = await db
    .prepare(
      `SELECT m.id AS memberId, t.version FROM members m
    JOIN trips t ON t.id = m.trip_id WHERE m.trip_id = ? AND m.user_id = ?`,
    )
    .bind(tripId, userId)
    .first<Membership>();
  if (!member)
    throw new HttpError(
      404,
      "This trip was not found or you do not have access to it.",
    );
  return member;
}

async function redis(env: Env, command: (string | number)[]): Promise<unknown> {
  if (!env.UPSTASH_REDIS_REST_URL || !env.UPSTASH_REDIS_REST_TOKEN) return null;
  try {
    const response = await fetch(
      env.UPSTASH_REDIS_REST_URL.replace(/\/$/, ""),
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.UPSTASH_REDIS_REST_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(command),
        signal: AbortSignal.timeout(1500),
      },
    );
    if (!response.ok) return null;
    const data = (await response.json()) as {
      result?: unknown;
      error?: string;
    };
    return data.error ? null : (data.result ?? null);
  } catch {
    // Cache outages never change the result of a durable D1 operation.
    return null;
  }
}

export async function tripDetail(
  db: Database,
  env: Env,
  ctx: ExecutionContext,
  tripId: string,
  identity: Identity,
): Promise<TripDetail> {
  // This primary database lookup is mandatory, even on a Redis hit.
  const viewer = await membership(db, tripId, identity.user.id);
  const key = `budgetly:trip:v1:${tripId}:${viewer.version}`;
  const cached = await redis(env, ["GET", key]);
  if (typeof cached === "string") {
    try {
      const snapshot = JSON.parse(cached) as Snapshot;
      if (
        snapshot.version === viewer.version &&
        snapshot.trip.id === tripId &&
        Array.isArray(snapshot.members) &&
        Array.isArray(snapshot.expenses) &&
        Array.isArray(snapshot.settlements)
      ) {
        return {
          trip: snapshot.trip,
          members: snapshot.members,
          expenses: snapshot.expenses,
          settlements: snapshot.settlements,
          currentMemberId: viewer.memberId,
        };
      }
    } catch {
      // An expired cache schema or malformed entry is a cache miss, not a failed trip.
    }
  }
  // D1 batches execute as a transaction: generation and all ledger rows are one snapshot.
  const result = await db.batch([
    db
      .prepare(`SELECT ${TRIP_COLUMNS}, version FROM trips WHERE id = ?`)
      .bind(tripId),
    db
      .prepare(
        `SELECT ${MEMBER_COLUMNS} FROM members WHERE trip_id = ? ORDER BY created_at, id`,
      )
      .bind(tripId),
    db
      .prepare(
        `SELECT id, trip_id AS tripId, title, total_cents AS totalCents, category, date, notes,
      created_by AS createdBy, created_at AS createdAt, updated_at AS updatedAt, version
      FROM expenses WHERE trip_id = ? ORDER BY date DESC, created_at DESC, id`,
      )
      .bind(tripId),
    db
      .prepare(
        "SELECT expense_id AS expenseId, member_id AS memberId, amount_cents AS amountCents FROM expense_payments WHERE trip_id = ? ORDER BY member_id",
      )
      .bind(tripId),
    db
      .prepare(
        "SELECT expense_id AS expenseId, member_id AS memberId, amount_cents AS amountCents FROM expense_shares WHERE trip_id = ? ORDER BY member_id",
      )
      .bind(tripId),
    db
      .prepare(
        `SELECT id, trip_id AS tripId, from_member_id AS fromMemberId, to_member_id AS toMemberId,
      amount_cents AS amountCents, date, notes, created_by AS createdBy, created_at AS createdAt
      FROM settlements WHERE trip_id = ? ORDER BY date DESC, created_at DESC, id`,
      )
      .bind(tripId),
  ]);
  const row = result[0].results[0] as unknown as Trip & { version: number };
  if (!row) throw new HttpError(404, "This trip no longer exists.");
  const { version, ...trip } = row;
  const expenses = result[2].results as unknown as Expense[];
  const byId = new Map(
    expenses.map((expense) => {
      expense.payments = [];
      expense.shares = [];
      return [expense.id, expense];
    }),
  );
  for (const payment of result[3].results as unknown as AllocationRow[]) {
    byId
      .get(payment.expenseId)
      ?.payments.push({
        memberId: payment.memberId,
        amountCents: payment.amountCents,
      });
  }
  for (const share of result[4].results as unknown as AllocationRow[]) {
    byId
      .get(share.expenseId)
      ?.shares.push({
        memberId: share.memberId,
        amountCents: share.amountCents,
      });
  }
  const snapshot: Snapshot = {
    version,
    trip,
    members: result[1].results as unknown as Member[],
    expenses,
    settlements: result[5].results as unknown as Settlement[],
  };
  // A later reader never consults this generation after a write changes the DB version.
  // Old fills therefore cannot overwrite the current generation or leak viewer state.
  ctx.waitUntil(
    redis(env, [
      "SET",
      `budgetly:trip:v1:${tripId}:${version}`,
      JSON.stringify(snapshot),
      "EX",
      300,
    ]),
  );
  return {
    trip,
    members: snapshot.members,
    expenses,
    settlements: snapshot.settlements,
    currentMemberId: viewer.memberId,
  };
}

export async function listTrips(
  db: Database,
  identity: Identity,
): Promise<TripSummary[]> {
  const results = await db
    .prepare(
      `SELECT t.id, t.name, t.destination, t.currency,
    t.start_date AS startDate, t.end_date AS endDate, t.budget_cents AS budgetCents,
    t.created_by AS createdBy, t.created_at AS createdAt, m.id AS memberId,
    (SELECT COUNT(*) FROM members WHERE trip_id = t.id) AS memberCount,
    COALESCE((SELECT SUM(total_cents) FROM expenses WHERE trip_id = t.id), 0) AS totalCents,
    COALESCE((SELECT SUM(amount_cents) FROM expense_payments WHERE trip_id = t.id AND member_id = m.id), 0)
    - COALESCE((SELECT SUM(amount_cents) FROM expense_shares WHERE trip_id = t.id AND member_id = m.id), 0)
    + COALESCE((SELECT SUM(amount_cents) FROM settlements WHERE trip_id = t.id AND from_member_id = m.id), 0)
    - COALESCE((SELECT SUM(amount_cents) FROM settlements WHERE trip_id = t.id AND to_member_id = m.id), 0) AS balanceCents
    FROM trips t JOIN members m ON m.trip_id = t.id WHERE m.user_id = ?
    ORDER BY t.created_at DESC, t.id`,
    )
    .bind(identity.user.id)
    .all<TripSummary>();
  return results.results;
}
