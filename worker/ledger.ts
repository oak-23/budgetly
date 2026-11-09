import type { ExpenseInput } from "../shared/types.ts";
import { validateExpenseInput } from "../shared/money.ts";
import type { Database, Identity } from "./auth.ts";
import { HttpError, settlementInput } from "./http.ts";

async function memberIds(db: Database, tripId: string): Promise<string[]> {
  const rows = await db
    .prepare("SELECT id FROM members WHERE trip_id = ?")
    .bind(tripId)
    .all<{ id: string }>();
  return rows.results.map((row) => row.id);
}

export async function saveExpense(
  db: Database,
  tripId: string,
  identity: Identity,
  data: Record<string, unknown>,
  expenseId?: string,
): Promise<void> {
  const ids = await memberIds(db, tripId);
  try {
    validateExpenseInput(data, ids);
  } catch (error) {
    throw new HttpError(
      400,
      error instanceof Error ? error.message : "Check the expense details.",
    );
  }
  const input: ExpenseInput = data;
  if (
    expenseId &&
    (!Number.isSafeInteger(input.version) || (input.version ?? 0) < 1)
  ) {
    throw new HttpError(
      400,
      "An expense version is required to save your edit. Refresh the trip and try again.",
    );
  }
  const now = new Date().toISOString();
  const id = expenseId ?? crypto.randomUUID();
  const writeToken = crypto.randomUUID();
  const statements: D1PreparedStatement[] = [];
  if (expenseId) {
    statements.push(
      db
        .prepare(
          `UPDATE expenses SET title = ?, total_cents = ?, category = ?, date = ?, notes = ?,
      updated_at = ?, version = version + 1, write_token = ? WHERE id = ? AND trip_id = ? AND version = ?`,
        )
        .bind(
          input.title.trim(),
          input.totalCents,
          input.category,
          input.date,
          input.notes.trim(),
          now,
          writeToken,
          id,
          tripId,
          input.version,
        ),
    );
    // The token belongs only to this update. A lost optimistic-lock race cannot delete
    // the winning writer's allocations or insert any part of the losing edit.
    for (const table of ["expense_payments", "expense_shares"]) {
      statements.push(
        db
          .prepare(
            `DELETE FROM ${table} WHERE expense_id = ? AND trip_id = ?
        AND EXISTS (SELECT 1 FROM expenses WHERE id = ? AND trip_id = ? AND write_token = ?)`,
          )
          .bind(id, tripId, id, tripId, writeToken),
      );
    }
  } else {
    statements.push(
      db
        .prepare(
          `INSERT INTO expenses
      (id, trip_id, title, total_cents, category, date, notes, created_by, created_at, updated_at, version, write_token)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
        )
        .bind(
          id,
          tripId,
          input.title.trim(),
          input.totalCents,
          input.category,
          input.date,
          input.notes.trim(),
          identity.user.id,
          now,
          now,
          writeToken,
        ),
    );
  }
  for (const [table, allocations] of [
    ["expense_payments", input.payments],
    ["expense_shares", input.shares],
  ] as const) {
    for (const allocation of allocations) {
      statements.push(
        db
          .prepare(
            `INSERT INTO ${table} (expense_id, trip_id, member_id, amount_cents)
        SELECT ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM expenses WHERE id = ? AND trip_id = ? AND write_token = ?)`,
          )
          .bind(
            id,
            tripId,
            allocation.memberId,
            allocation.amountCents,
            id,
            tripId,
            writeToken,
          ),
      );
    }
  }
  const results = await db.batch(statements);
  if (expenseId && !results[0].meta.changes) {
    const existing = await db
      .prepare("SELECT id FROM expenses WHERE id = ? AND trip_id = ?")
      .bind(id, tripId)
      .first();
    if (!existing) throw new HttpError(404, "This expense has been deleted.");
    throw new HttpError(
      409,
      "Someone changed this expense while you were editing. Refresh the trip before saving again.",
    );
  }
}

export async function deleteExpense(
  db: Database,
  tripId: string,
  expenseId: string,
): Promise<void> {
  // Cascading foreign keys delete both allocation sets in the same SQLite statement.
  const result = await db
    .prepare("DELETE FROM expenses WHERE id = ? AND trip_id = ?")
    .bind(expenseId, tripId)
    .run();
  if (!result.meta.changes)
    throw new HttpError(404, "This expense was not found.");
}

export async function addSettlement(
  db: Database,
  tripId: string,
  identity: Identity,
  data: Record<string, unknown>,
): Promise<void> {
  const input = settlementInput(data, await memberIds(db, tripId));
  await db
    .prepare(
      `INSERT INTO settlements
    (id, trip_id, from_member_id, to_member_id, amount_cents, date, notes, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      crypto.randomUUID(),
      tripId,
      input.fromMemberId,
      input.toMemberId,
      input.amountCents,
      input.date,
      input.notes,
      identity.user.id,
      new Date().toISOString(),
    )
    .run();
}

export async function deleteSettlement(
  db: Database,
  tripId: string,
  settlementId: string,
): Promise<void> {
  const result = await db
    .prepare("DELETE FROM settlements WHERE id = ? AND trip_id = ?")
    .bind(settlementId, tripId)
    .run();
  if (!result.meta.changes)
    throw new HttpError(404, "This repayment was not found.");
}
