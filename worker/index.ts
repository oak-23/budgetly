import type { InvitePreview } from "../shared/types.ts";
import {
  authenticate,
  authSession,
  login,
  logout,
  randomToken,
  register,
  renew,
} from "./auth.ts";
import type { Database, Identity } from "./auth.ts";
import { body, checkOrigin, HttpError, json, text, tripInput } from "./http.ts";
import type { Env } from "./http.ts";
import {
  addSettlement,
  deleteExpense,
  deleteSettlement,
  saveExpense,
} from "./ledger.ts";
import { listTrips, membership, tripDetail } from "./trips.ts";

interface InviteRow {
  id: string;
  name: string;
  destination: string;
}

async function invitation(db: Database, token: string): Promise<InviteRow> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token))
    throw new HttpError(
      404,
      "This invitation was not found. Ask a trip member for a new link.",
    );
  const trip = await db
    .prepare("SELECT id, name, destination FROM trips WHERE invite_token = ?")
    .bind(token)
    .first<InviteRow>();
  if (!trip)
    throw new HttpError(
      404,
      "This invitation was not found. Ask a trip member for a new link.",
    );
  return trip;
}

async function joinTrip(
  db: Database,
  trip: InviteRow,
  identity: Identity,
  input: Record<string, unknown>,
): Promise<void> {
  if (
    input.memberId !== undefined &&
    (typeof input.memberId !== "string" || !input.memberId)
  ) {
    throw new HttpError(
      400,
      "Choose an available trip member, or join as yourself.",
    );
  }
  const existing = await db
    .prepare("SELECT id FROM members WHERE trip_id = ? AND user_id = ?")
    .bind(trip.id, identity.user.id)
    .first();
  if (existing) return;
  try {
    if (typeof input.memberId === "string") {
      const result = await db
        .prepare(
          "UPDATE members SET user_id = ? WHERE id = ? AND trip_id = ? AND user_id IS NULL",
        )
        .bind(identity.user.id, input.memberId, trip.id)
        .run();
      if (!result.meta.changes)
        throw new HttpError(
          409,
          "That member is no longer available. Choose another member or join as yourself.",
        );
    } else {
      await db
        .prepare(
          "INSERT INTO members (id, trip_id, user_id, name, created_at) VALUES (?, ?, ?, ?, ?)",
        )
        .bind(
          crypto.randomUUID(),
          trip.id,
          identity.user.id,
          identity.user.name,
          new Date().toISOString(),
        )
        .run();
    }
  } catch (error) {
    if (
      error instanceof Error &&
      /UNIQUE constraint failed: members.trip_id, members.user_id/.test(
        error.message,
      )
    ) {
      // Two requests from the same account may join concurrently; the unique
      // constraint makes a single durable membership rather than duplicate people.
      const member = await db
        .prepare("SELECT id FROM members WHERE trip_id = ? AND user_id = ?")
        .bind(trip.id, identity.user.id)
        .first();
      if (member) return;
    }
    throw error;
  }
}

async function api(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  // Anchor each request on the primary. A just-written trip generation must never
  // be replaced by an older replica's generation before consulting Redis.
  const db = env.DB.withSession("first-primary");
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/$/, "");
  const method = request.method;
  if (!["GET", "HEAD"].includes(method)) checkOrigin(request);

  if (path === "/api/auth/register" && method === "POST") {
    const result = await register(db, request, await body(request));
    return json(result.session, 201, { "Set-Cookie": result.cookie });
  }
  if (path === "/api/auth/login" && method === "POST") {
    const result = await login(db, request, await body(request));
    return json(result.session, 200, { "Set-Cookie": result.cookie });
  }
  if (path === "/api/auth/logout" && method === "POST") {
    return json({ ok: true }, 200, { "Set-Cookie": await logout(db, request) });
  }

  const inviteMatch = /^\/api\/invites\/([A-Za-z0-9_-]+)(\/join)?$/.exec(path);
  if (inviteMatch && !inviteMatch[2] && method === "GET") {
    const trip = await invitation(db, inviteMatch[1]);
    const members = await db
      .prepare(
        "SELECT id, name FROM members WHERE trip_id = ? AND user_id IS NULL ORDER BY created_at, id",
      )
      .bind(trip.id)
      .all<{ id: string; name: string }>();
    const preview: InvitePreview = {
      tripName: trip.name,
      destination: trip.destination,
      availableMembers: members.results,
    };
    return json(preview);
  }

  const identity = await authenticate(db, request);
  if (path === "/api/session") {
    if (method === "GET") return json(authSession(identity));
    if (method === "PATCH") {
      const input = await body(request);
      const result = await renew(db, request, identity, input.rememberDevice);
      return json(result.session, 200, { "Set-Cookie": result.cookie });
    }
    throw new HttpError(405, "This action is not supported for your session.");
  }
  if (inviteMatch?.[2] && method === "POST") {
    const trip = await invitation(db, inviteMatch[1]);
    await joinTrip(db, trip, identity, await body(request));
    return json(await tripDetail(db, env, ctx, trip.id, identity));
  }
  if (path === "/api/trips") {
    if (method === "GET") return json(await listTrips(db, identity));
    if (method === "POST") {
      const input = tripInput(await body(request));
      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      await db.batch([
        db
          .prepare(
            `INSERT INTO trips (id, name, destination, currency, start_date, end_date, budget_cents, created_by, created_at, invite_token)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            id,
            input.name,
            input.destination,
            input.currency,
            input.startDate,
            input.endDate,
            input.budgetCents,
            identity.user.id,
            now,
            randomToken(),
          ),
        db
          .prepare(
            "INSERT INTO members (id, trip_id, user_id, name, created_at) VALUES (?, ?, ?, ?, ?)",
          )
          .bind(
            crypto.randomUUID(),
            id,
            identity.user.id,
            identity.user.name,
            now,
          ),
      ]);
      return json(await tripDetail(db, env, ctx, id, identity), 201);
    }
    throw new HttpError(405, "This action is not supported for trips.");
  }

  const tripMatch =
    /^\/api\/trips\/([A-Za-z0-9_-]+)(?:\/(members|expenses|settlements|invite)(?:\/([A-Za-z0-9_-]+))?)?$/.exec(
      path,
    );
  if (!tripMatch) throw new HttpError(404, "This API endpoint was not found.");
  const [, tripId, resource, itemId] = tripMatch;
  await membership(db, tripId, identity.user.id);
  if (!resource) {
    if (method === "GET")
      return json(await tripDetail(db, env, ctx, tripId, identity));
    if (method === "PATCH") {
      const input = tripInput(await body(request));
      const result = await db
        .prepare(
          `UPDATE trips SET name = ?, destination = ?, start_date = ?, end_date = ?, budget_cents = ? WHERE id = ? AND currency = ?`,
        )
        .bind(
          input.name,
          input.destination,
          input.startDate,
          input.endDate,
          input.budgetCents,
          tripId,
          input.currency,
        )
        .run();
      if (!result.meta.changes) {
        throw new HttpError(400, "A trip’s currency cannot change after creation.");
      }
      return json(await tripDetail(db, env, ctx, tripId, identity));
    }
  } else if (resource === "members" && !itemId && method === "POST") {
    const input = await body(request);
    const name = text(input.name, "Member name", 80, 1);
    await db
      .prepare(
        "INSERT INTO members (id, trip_id, user_id, name, created_at) VALUES (?, ?, NULL, ?, ?)",
      )
      .bind(crypto.randomUUID(), tripId, name, new Date().toISOString())
      .run();
    return json(await tripDetail(db, env, ctx, tripId, identity), 201);
  } else if (resource === "expenses") {
    if (method === "POST" && !itemId) {
      await saveExpense(db, tripId, identity, await body(request));
      return json(await tripDetail(db, env, ctx, tripId, identity), 201);
    }
    if (method === "PUT" && itemId) {
      await saveExpense(db, tripId, identity, await body(request), itemId);
      return json(await tripDetail(db, env, ctx, tripId, identity));
    }
    if (method === "DELETE" && itemId) {
      await deleteExpense(db, tripId, itemId);
      return json(await tripDetail(db, env, ctx, tripId, identity));
    }
  } else if (resource === "settlements") {
    if (method === "POST" && !itemId) {
      await addSettlement(db, tripId, identity, await body(request));
      return json(await tripDetail(db, env, ctx, tripId, identity), 201);
    }
    if (method === "DELETE" && itemId) {
      await deleteSettlement(db, tripId, itemId);
      return json(await tripDetail(db, env, ctx, tripId, identity));
    }
  } else if (resource === "invite" && !itemId && method === "GET") {
    const row = await db
      .prepare("SELECT invite_token AS token FROM trips WHERE id = ?")
      .bind(tripId)
      .first<{ token: string }>();
    if (!row) throw new HttpError(404, "This trip was not found.");
    return json(row);
  }
  throw new HttpError(
    405,
    "This action is not supported for this trip resource.",
  );
}

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (path === "/api" || path.startsWith("/api/")) {
      try {
        return await api(request, env, ctx);
      } catch (error) {
        if (error instanceof HttpError) {
          return json(
            { error: error.message },
            error.status,
            error.status === 429 ? { "Retry-After": "900" } : undefined,
          );
        }
        // Do not log request bodies, cookies, invite links, SQL bindings, or auth secrets.
        return json({ error: "Something went wrong. Please try again." }, 500);
      }
    }
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
