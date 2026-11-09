import assert from "node:assert/strict";
import test from "node:test";
import {
  computeBalances,
  equalShares,
  parseMoney,
  simplifyDebts,
  validateExpenseInput,
} from "./money.ts";
import type { ExpenseInput } from "./types.ts";

const members = ["ava", "ben", "cy"];
const dinner: ExpenseInput = {
  title: "Dinner by the harbour",
  totalCents: 12_000,
  category: "food",
  date: "2026-11-09",
  notes: "Different meals, two people paid",
  payments: [
    { memberId: "ava", amountCents: 8_000 },
    { memberId: "ben", amountCents: 4_000 },
  ],
  shares: [
    { memberId: "ava", amountCents: 2_000 },
    { memberId: "ben", amountCents: 5_000 },
    { memberId: "cy", amountCents: 5_000 },
  ],
};

test("unequal dinner includes both payers, their own shares, and a partial repayment", () => {
  assert.doesNotThrow(() => validateExpenseInput(dinner, members));
  const balances = computeBalances(
    members,
    [dinner],
    [{ fromMemberId: "cy", toMemberId: "ava", amountCents: 2_000 }],
  );
  assert.deepEqual(balances, [
    {
      memberId: "ava",
      paidCents: 8_000,
      owedCents: 2_000,
      settledCents: -2_000,
      balanceCents: 4_000,
    },
    {
      memberId: "ben",
      paidCents: 4_000,
      owedCents: 5_000,
      settledCents: 0,
      balanceCents: -1_000,
    },
    {
      memberId: "cy",
      paidCents: 0,
      owedCents: 5_000,
      settledCents: 2_000,
      balanceCents: -3_000,
    },
  ]);
  assert.equal(
    balances.reduce((sum, balance) => sum + balance.balanceCents, 0),
    0,
  );
  assert.deepEqual(simplifyDebts(balances), [
    { fromMemberId: "cy", toMemberId: "ava", amountCents: 3_000 },
    { fromMemberId: "ben", toMemberId: "ava", amountCents: 1_000 },
  ]);
});

test("equal splits assign the indivisible cent in member order, permitting zero owed shares", () => {
  assert.deepEqual(equalShares(100, members), [
    { memberId: "ava", amountCents: 34 },
    { memberId: "ben", amountCents: 33 },
    { memberId: "cy", amountCents: 33 },
  ]);
  const shares = equalShares(1, members);
  assert.deepEqual(shares, [
    { memberId: "ava", amountCents: 1 },
    { memberId: "ben", amountCents: 0 },
    { memberId: "cy", amountCents: 0 },
  ]);
  assert.doesNotThrow(() =>
    validateExpenseInput(
      {
        ...dinner,
        totalCents: 1,
        payments: [{ memberId: "ben", amountCents: 1 }],
        shares,
      },
      members,
    ),
  );
  assert.throws(() => equalShares(1, []));
  assert.throws(() => equalShares(1, ["ava", "ava"]));
});

test("payments and owed shares must each conserve the exact expense total", () => {
  assert.throws(() =>
    validateExpenseInput(
      {
        ...dinner,
        shares: dinner.shares.map((share) => ({
          ...share,
          amountCents: share.amountCents - 1,
        })),
      },
      members,
    ),
  );
  assert.throws(() =>
    validateExpenseInput(
      {
        ...dinner,
        payments: [{ memberId: "ava", amountCents: dinner.totalCents + 1 }],
      },
      members,
    ),
  );
  assert.throws(() =>
    computeBalances(members, [{ payments: dinner.payments, shares: [] }], []),
  );
  assert.throws(() =>
    validateExpenseInput(
      {
        ...dinner,
        payments: [...dinner.payments, { memberId: "cy", amountCents: 0 }],
      },
      members,
    ),
  );
  for (const totalCents of [0, -1, 1.5, NaN, Infinity, 1_000_000_001]) {
    assert.throws(() =>
      validateExpenseInput({ ...dinner, totalCents }, members),
    );
  }
  for (const amountCents of [-1, 0.5, NaN, Infinity, 1_000_000_001]) {
    assert.throws(() =>
      validateExpenseInput(
        {
          ...dinner,
          shares: [{ memberId: "ava", amountCents }],
        },
        members,
      ),
    );
  }
});

test("allocations and repayments reject cross-trip or duplicate identities", () => {
  for (const field of ["payments", "shares"] as const) {
    assert.throws(() =>
      validateExpenseInput(
        {
          ...dinner,
          [field]: [
            { memberId: "another-trip-member", amountCents: dinner.totalCents },
          ],
        },
        members,
      ),
    );
    assert.throws(() =>
      validateExpenseInput(
        {
          ...dinner,
          [field]: [
            { memberId: "ava", amountCents: 6_000 },
            { memberId: "ava", amountCents: 6_000 },
          ],
        },
        members,
      ),
    );
  }
  assert.throws(() => computeBalances(["ava", "ava"], [], []));
  assert.throws(() =>
    computeBalances(
      members,
      [
        {
          payments: [{ memberId: "another-trip-member", amountCents: 1 }],
          shares: [{ memberId: "ava", amountCents: 1 }],
        },
      ],
      [],
    ),
  );
  for (const toMemberId of ["another-trip-member", "ava"]) {
    assert.throws(() =>
      computeBalances(
        members,
        [],
        [{ fromMemberId: "ava", toMemberId, amountCents: 1 }],
      ),
    );
  }
});

test("expense metadata requires a real calendar date and a positive integer edit version", () => {
  assert.doesNotThrow(() =>
    validateExpenseInput(
      { ...dinner, date: "2024-02-29", version: 1 },
      members,
    ),
  );
  assert.doesNotThrow(() =>
    validateExpenseInput({ ...dinner, date: "2000-02-29" }, members),
  );
  for (const date of [
    "2025-02-29",
    "1900-02-29",
    "2026-04-31",
    "2026-13-01",
    "2026-00-01",
    "2026-11-00",
    "2026-1-09",
    "2026-11-09T12:00:00Z",
  ]) {
    assert.throws(() => validateExpenseInput({ ...dinner, date }, members));
  }
  for (const version of [
    null,
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    "1",
    Number.MAX_SAFE_INTEGER + 1,
  ]) {
    assert.throws(() => validateExpenseInput({ ...dinner, version }, members));
  }
  for (const patch of [
    { title: "" },
    { title: "   " },
    { title: 7 },
    { category: "invalid" },
    { category: "__proto__" },
    { notes: null },
  ]) {
    assert.throws(() => validateExpenseInput({ ...dinner, ...patch }, members));
  }
});

test("suggested transfers are deterministic, leave inputs intact, and settle all balances", () => {
  const balances = computeBalances(
    ["ava", "ben", "cy", "dee"],
    [
      {
        payments: [
          { memberId: "ava", amountCents: 500 },
          { memberId: "ben", amountCents: 500 },
        ],
        shares: [
          { memberId: "cy", amountCents: 500 },
          { memberId: "dee", amountCents: 500 },
        ],
      },
    ],
    [],
  );
  const original = structuredClone(balances);
  const transfers = simplifyDebts(balances);
  assert.deepEqual(transfers, [
    { fromMemberId: "cy", toMemberId: "ava", amountCents: 500 },
    { fromMemberId: "dee", toMemberId: "ben", amountCents: 500 },
  ]);
  assert.deepEqual(simplifyDebts([...balances].reverse()), transfers);
  assert.deepEqual(balances, original);
  const remaining = new Map(
    balances.map((balance) => [balance.memberId, balance.balanceCents]),
  );
  for (const transfer of transfers) {
    assert.ok(
      Number.isSafeInteger(transfer.amountCents) && transfer.amountCents > 0,
    );
    remaining.set(
      transfer.fromMemberId,
      remaining.get(transfer.fromMemberId)! + transfer.amountCents,
    );
    remaining.set(
      transfer.toMemberId,
      remaining.get(transfer.toMemberId)! - transfer.amountCents,
    );
  }
  assert.deepEqual([...remaining.values()], [0, 0, 0, 0]);
  assert.deepEqual(simplifyDebts(computeBalances(members, [], [])), []);
  assert.throws(() => simplifyDebts([{ ...balances[0]!, balanceCents: 1 }]));
});

test("money parsing accepts comma or dot decimals and rejects ambiguity or fractional cents", () => {
  for (const [text, expected] of [
    [" 12,34 ", 1234],
    ["12.34", 1234],
    ["12,3", 1230],
    ["12", 1200],
    ["0,01", 1],
    ["0", 0],
    ["10000000.00", 1_000_000_000],
  ] as const) {
    assert.equal(parseMoney(text), expected);
  }
  for (const text of [
    "",
    "  ",
    "-1",
    "+1",
    "1e2",
    "NaN",
    "Infinity",
    "1.234",
    "1,234",
    "1,234.56",
    "1.234,56",
    "1 000",
    "€12",
    "10000000.01",
    "999999999999999999999",
  ]) {
    assert.equal(parseMoney(text), null);
  }
});
