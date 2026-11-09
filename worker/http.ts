import type { SettlementInput, TripInput } from "../shared/types.ts";

export interface Env {
  DB: D1Database;
  ASSETS?: Fetcher;
  UPSTASH_REDIS_REST_URL?: string;
  UPSTASH_REDIS_REST_TOKEN?: string;
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function json(
  data: unknown,
  status = 200,
  headers?: HeadersInit,
): Response {
  const responseHeaders = new Headers(headers);
  responseHeaders.set("Content-Type", "application/json; charset=utf-8");
  responseHeaders.set("Cache-Control", "no-store");
  responseHeaders.set("X-Content-Type-Options", "nosniff");
  return new Response(JSON.stringify(data), {
    status,
    headers: responseHeaders,
  });
}

export function checkOrigin(request: Request): void {
  const origin = request.headers.get("Origin");
  const site = request.headers.get("Sec-Fetch-Site");
  if (
    (origin !== null && origin !== new URL(request.url).origin) ||
    site === "cross-site" ||
    site === "same-site"
  ) {
    throw new HttpError(403, "Please make this request from the Budgetly app.");
  }
}

export async function body(request: Request): Promise<Record<string, unknown>> {
  if (
    !/^application\/json(?:\s*;|$)/i.test(
      request.headers.get("Content-Type") ?? "",
    )
  ) {
    throw new HttpError(415, "Send the request as JSON.");
  }
  const maximum = 32 * 1024;
  const length = request.headers.get("Content-Length");
  if (length !== null && Number(length) > maximum)
    throw new HttpError(413, "This request is too large.");
  if (!request.body)
    throw new HttpError(400, "A JSON request body is required.");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maximum) {
        await reader.cancel();
        throw new HttpError(413, "This request is too large.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    const data: unknown = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    );
    if (!data || typeof data !== "object" || Array.isArray(data))
      throw new Error();
    return data as Record<string, unknown>;
  } catch {
    throw new HttpError(400, "The request must contain a valid JSON object.");
  }
}

export function text(
  value: unknown,
  label: string,
  maximum: number,
  minimum = 0,
): string {
  if (typeof value !== "string")
    throw new HttpError(400, `${label} must be text.`);
  const cleaned = value.trim();
  if (cleaned.length < minimum || cleaned.length > maximum) {
    throw new HttpError(
      400,
      `${label} must be ${minimum ? `${minimum}–` : "at most "}${maximum} characters.`,
    );
  }
  return cleaned;
}

export function date(value: unknown): string {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    value < "0001-01-01" ||
    value > "9999-12-31"
  ) {
    throw new HttpError(400, "Choose a valid date.");
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (
    !Number.isFinite(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== value
  ) {
    throw new HttpError(400, "Choose a valid date.");
  }
  return value;
}

export function cents(
  value: unknown,
  label: string,
  allowZero = false,
): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < (allowZero ? 0 : 1) ||
    value > 1_000_000_000
  ) {
    throw new HttpError(
      400,
      `${label} must be ${allowZero ? "a nonnegative" : "a positive"} amount of at most 10,000,000.00.`,
    );
  }
  return value;
}

export function tripInput(input: Record<string, unknown>): TripInput {
  const name = text(input.name, "Trip name", 100, 1);
  const destination = text(input.destination, "Destination", 120);
  if (
    input.currency !== "EUR" &&
    input.currency !== "GBP" &&
    input.currency !== "USD"
  ) {
    throw new HttpError(400, "Choose EUR, GBP, or USD as the trip currency.");
  }
  const startDate = input.startDate === "" ? "" : date(input.startDate);
  const endDate = input.endDate === "" ? "" : date(input.endDate);
  if (startDate && endDate && endDate < startDate)
    throw new HttpError(400, "The end date cannot be before the start date.");
  return {
    name,
    destination,
    currency: input.currency,
    startDate,
    endDate,
    budgetCents:
      input.budgetCents === null
        ? null
        : cents(input.budgetCents, "Budget", true),
  };
}

export function settlementInput(
  input: Record<string, unknown>,
  memberIds: string[],
): SettlementInput {
  if (
    typeof input.fromMemberId !== "string" ||
    typeof input.toMemberId !== "string" ||
    !memberIds.includes(input.fromMemberId) ||
    !memberIds.includes(input.toMemberId)
  ) {
    throw new HttpError(
      400,
      "Both repayment members must belong to this trip.",
    );
  }
  if (input.fromMemberId === input.toMemberId)
    throw new HttpError(400, "Choose two different members for a repayment.");
  return {
    fromMemberId: input.fromMemberId,
    toMemberId: input.toMemberId,
    amountCents: cents(input.amountCents, "Repayment"),
    date: date(input.date),
    notes: text(input.notes, "Notes", 2000),
  };
}
