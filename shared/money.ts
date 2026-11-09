import type {
  Allocation,
  Category,
  Currency,
  Expense,
  ExpenseInput,
  MemberBalance,
  Settlement,
  SuggestedTransfer,
} from "./types.ts";

const MAX_CENTS = 1_000_000_000;
const categories: Record<Category, true> = {
  food: true,
  stay: true,
  transport: true,
  activities: true,
  shopping: true,
  other: true,
};
const formatters: Record<Currency, Intl.NumberFormat> = {
  EUR: new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" }),
  GBP: new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }),
  USD: new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }),
};

function assertCents(
  value: unknown,
  positive = false,
): asserts value is number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < (positive ? 1 : 0) ||
    value > MAX_CENTS
  ) {
    throw new Error(
      `Amounts must be ${positive ? "positive" : "nonnegative"} whole cents, no more than 10,000,000.`,
    );
  }
}

function assertSafeTotal(value: number): void {
  if (!Number.isSafeInteger(value))
    throw new Error("The combined amount is too large.");
}

function knownMembers(memberIds: string[]): Set<string> {
  const members = new Set<string>();
  for (const id of memberIds) {
    if (typeof id !== "string" || !id.trim() || members.has(id)) {
      throw new Error("Each member must have a unique, nonempty identity.");
    }
    members.add(id);
  }
  return members;
}

function allocationTotal(
  value: unknown,
  members: Set<string>,
  payments: boolean,
): number {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(
      payments
        ? "Choose at least one payer."
        : "Choose at least one participant.",
    );
  }
  const seen = new Set<string>();
  let total = 0;
  for (const allocation of value) {
    if (
      !allocation ||
      typeof allocation !== "object" ||
      !members.has(allocation.memberId)
    ) {
      throw new Error("Every allocation must belong to a member of this trip.");
    }
    if (seen.has(allocation.memberId))
      throw new Error("A member can appear only once in each allocation list.");
    seen.add(allocation.memberId);
    assertCents(allocation.amountCents, payments);
    total += allocation.amountCents;
    assertSafeTotal(total);
  }
  return total;
}

function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= days[month - 1]!;
}

export function parseMoney(value: string): number | null {
  if (typeof value !== "string") return null;
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  const whole = Number(match[1]);
  if (!Number.isSafeInteger(whole) || whole > MAX_CENTS / 100) return null;
  const cents = whole * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return Number.isSafeInteger(cents) && cents <= MAX_CENTS ? cents : null;
}

export function formatMoney(cents: number, currency: Currency = "EUR"): string {
  if (!Number.isSafeInteger(cents))
    throw new Error("Amounts must be whole cents.");
  const formatter = formatters[currency];
  if (!formatter) throw new Error("Choose EUR, GBP, or USD.");
  return formatter.format(cents / 100);
}

export function equalShares(
  totalCents: number,
  memberIds: string[],
): Allocation[] {
  assertCents(totalCents);
  knownMembers(memberIds);
  if (memberIds.length === 0)
    throw new Error("Choose at least one participant.");
  const base = Math.floor(totalCents / memberIds.length);
  const remainder = totalCents % memberIds.length;
  return memberIds.map((memberId, index) => ({
    memberId,
    amountCents: base + (index < remainder ? 1 : 0),
  }));
}

export function validateExpenseInput(
  input: unknown,
  memberIds: string[],
): asserts input is ExpenseInput {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new Error("Enter a valid expense.");
  const expense = input as Record<string, unknown>;
  if (
    typeof expense.title !== "string" ||
    !expense.title.trim() ||
    expense.title.length > 160
  ) {
    throw new Error("Enter an expense title of up to 160 characters.");
  }
  if (
    typeof expense.category !== "string" ||
    !Object.hasOwn(categories, expense.category)
  ) {
    throw new Error("Choose a valid expense category.");
  }
  if (!validDate(expense.date))
    throw new Error("Enter a real date in YYYY-MM-DD format.");
  if (typeof expense.notes !== "string" || expense.notes.length > 4000) {
    throw new Error("Notes must be text of up to 4,000 characters.");
  }
  if (
    expense.version !== undefined &&
    (typeof expense.version !== "number" ||
      !Number.isSafeInteger(expense.version) ||
      expense.version < 1)
  ) {
    throw new Error("The expense version must be a positive whole number.");
  }
  assertCents(expense.totalCents, true);
  const members = knownMembers(memberIds);
  const paid = allocationTotal(expense.payments, members, true);
  const owed = allocationTotal(expense.shares, members, false);
  if (paid !== expense.totalCents || owed !== expense.totalCents) {
    throw new Error(
      "Payments and shares must each add up exactly to the expense total.",
    );
  }
}

export function computeBalances(
  memberIds: string[],
  expenses: Pick<Expense, "payments" | "shares">[],
  settlements: Pick<
    Settlement,
    "fromMemberId" | "toMemberId" | "amountCents"
  >[],
): MemberBalance[] {
  const members = knownMembers(memberIds);
  const balances = new Map<string, MemberBalance>(
    memberIds.map((memberId) => [
      memberId,
      {
        memberId,
        paidCents: 0,
        owedCents: 0,
        settledCents: 0,
        balanceCents: 0,
      },
    ]),
  );
  for (const expense of expenses) {
    const paid = allocationTotal(expense.payments, members, true);
    const owed = allocationTotal(expense.shares, members, false);
    assertCents(paid, true);
    if (paid !== owed)
      throw new Error("Payments and shares must add up to the same amount.");
    for (const payment of expense.payments) {
      const balance = balances.get(payment.memberId)!;
      balance.paidCents += payment.amountCents;
      assertSafeTotal(balance.paidCents);
    }
    for (const share of expense.shares) {
      const balance = balances.get(share.memberId)!;
      balance.owedCents += share.amountCents;
      assertSafeTotal(balance.owedCents);
    }
  }
  for (const settlement of settlements) {
    const from = balances.get(settlement.fromMemberId);
    const to = balances.get(settlement.toMemberId);
    if (!from || !to || from === to)
      throw new Error(
        "A repayment must connect two different members of this trip.",
      );
    assertCents(settlement.amountCents, true);
    from.settledCents += settlement.amountCents;
    to.settledCents -= settlement.amountCents;
    assertSafeTotal(from.settledCents);
    assertSafeTotal(to.settledCents);
  }
  for (const balance of balances.values()) {
    balance.balanceCents =
      balance.paidCents - balance.owedCents + balance.settledCents;
    assertSafeTotal(balance.balanceCents);
  }
  return [...balances.values()];
}

export function simplifyDebts(balances: MemberBalance[]): SuggestedTransfer[] {
  knownMembers(balances.map((balance) => balance.memberId));
  let total = 0;
  const debtors: { memberId: string; amountCents: number }[] = [];
  const creditors: { memberId: string; amountCents: number }[] = [];
  for (const balance of balances) {
    if (!Number.isSafeInteger(balance.balanceCents))
      throw new Error("Balances must be whole cents.");
    total += balance.balanceCents;
    assertSafeTotal(total);
    if (balance.balanceCents < 0)
      debtors.push({
        memberId: balance.memberId,
        amountCents: -balance.balanceCents,
      });
    if (balance.balanceCents > 0)
      creditors.push({
        memberId: balance.memberId,
        amountCents: balance.balanceCents,
      });
  }
  if (total !== 0) throw new Error("Member balances must add up to zero.");
  const order = (
    a: { memberId: string; amountCents: number },
    b: { memberId: string; amountCents: number },
  ) =>
    b.amountCents - a.amountCents ||
    (a.memberId < b.memberId ? -1 : a.memberId > b.memberId ? 1 : 0);
  debtors.sort(order);
  creditors.sort(order);
  const transfers: SuggestedTransfer[] = [];
  let debtorIndex = 0;
  let creditorIndex = 0;
  while (debtorIndex < debtors.length && creditorIndex < creditors.length) {
    const debtor = debtors[debtorIndex]!;
    const creditor = creditors[creditorIndex]!;
    const amountCents = Math.min(debtor.amountCents, creditor.amountCents);
    transfers.push({
      fromMemberId: debtor.memberId,
      toMemberId: creditor.memberId,
      amountCents,
    });
    debtor.amountCents -= amountCents;
    creditor.amountCents -= amountCents;
    if (debtor.amountCents === 0) debtorIndex++;
    if (creditor.amountCents === 0) creditorIndex++;
  }
  return transfers;
}
