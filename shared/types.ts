export type Currency = "EUR" | "GBP" | "USD";
export type Category =
  "food" | "stay" | "transport" | "activities" | "shopping" | "other";

export interface User {
  id: string;
  name: string;
  email: string;
}

export interface AuthSession {
  user: User;
  rememberDevice: boolean;
}

export interface Trip {
  id: string;
  name: string;
  destination: string;
  currency: Currency;
  startDate: string;
  endDate: string;
  budgetCents: number | null;
  createdBy: string;
  createdAt: string;
}

export interface TripInput {
  name: string;
  destination: string;
  currency: Currency;
  startDate: string;
  endDate: string;
  budgetCents: number | null;
}

export interface TripSummary extends Trip {
  memberCount: number;
  totalCents: number;
  balanceCents: number;
  memberId: string;
}

export interface Member {
  id: string;
  tripId: string;
  userId: string | null;
  name: string;
  createdAt: string;
}

export interface Allocation {
  memberId: string;
  amountCents: number;
}

export interface ExpenseInput {
  title: string;
  totalCents: number;
  category: Category;
  date: string;
  notes: string;
  payments: Allocation[];
  shares: Allocation[];
  version?: number;
}

export interface Expense extends ExpenseInput {
  id: string;
  tripId: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface SettlementInput {
  fromMemberId: string;
  toMemberId: string;
  amountCents: number;
  date: string;
  notes: string;
}

export interface Settlement extends SettlementInput {
  id: string;
  tripId: string;
  createdBy: string;
  createdAt: string;
}

export interface TripDetail {
  trip: Trip;
  members: Member[];
  expenses: Expense[];
  settlements: Settlement[];
  currentMemberId: string;
}

export interface InvitePreview {
  tripName: string;
  destination: string;
  availableMembers: Pick<Member, "id" | "name">[];
}

export interface MemberBalance {
  memberId: string;
  paidCents: number;
  owedCents: number;
  settledCents: number;
  balanceCents: number;
}

export interface SuggestedTransfer {
  fromMemberId: string;
  toMemberId: string;
  amountCents: number;
}
