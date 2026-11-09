import { useState, type FormEvent } from "react";
import { ArrowRight, Check, Plus } from "lucide-react";
import type {
  Currency,
  Expense,
  ExpenseInput,
  SettlementInput,
  SuggestedTransfer,
  Trip,
  TripDetail,
  TripInput,
} from "../shared/types";
import {
  equalShares,
  formatMoney,
  parseMoney,
  validateExpenseInput,
} from "../shared/money";
import { api } from "./api";
import { Avatar, categories, ErrorMessage, Modal, Spinner, today } from "./ui";

const decimal = (cents: number) => (cents / 100).toFixed(2);
const currencySymbol = (currency: Currency) =>
  ({ EUR: "€", GBP: "£", USD: "$" })[currency];

export function TripForm({
  trip,
  onClose,
  onSaved,
}: {
  trip?: Trip;
  onClose: () => void;
  onSaved: (detail: TripDetail) => void;
}) {
  const [name, setName] = useState(trip?.name ?? "");
  const [destination, setDestination] = useState(
    trip?.destination ?? "Paris, France",
  );
  const [currency, setCurrency] = useState<Currency>(trip?.currency ?? "EUR");
  const [startDate, setStartDate] = useState(trip?.startDate ?? "");
  const [endDate, setEndDate] = useState(trip?.endDate ?? "");
  const [budget, setBudget] = useState(
    trip?.budgetCents != null ? decimal(trip.budgetCents) : "",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    const budgetCents = budget.trim() ? parseMoney(budget) : null;
    if (budget.trim() && (budgetCents === null || budgetCents <= 0)) {
      setError(
        "Enter a budget greater than zero, with at most two decimal places.",
      );
      return;
    }
    if (endDate && (!startDate || endDate < startDate)) {
      setError("Choose a start date before the end date.");
      return;
    }
    setBusy(true);
    try {
      const input: TripInput = {
        name: name.trim(),
        destination: destination.trim(),
        currency,
        startDate,
        endDate,
        budgetCents,
      };
      onSaved(
        await api<TripDetail>(
          trip ? `/trips/${trip.id}` : "/trips",
          trip ? "PATCH" : "POST",
          input,
        ),
      );
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={trip ? "The trip details" : "Somewhere good awaits."}
      subtitle={
        trip
          ? "Keep everyone on the same page."
          : "Start with a place. Bring your people next."
      }
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <fieldset disabled={busy}>
          <label>
            Trip name
            <input
              autoFocus
              placeholder="Paris with friends"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              maxLength={80}
            />
          </label>
          <label>
            Destination
            <input
              placeholder="Paris, France"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              required
              maxLength={100}
            />
          </label>
          <div className="form-row">
            <label>
              From <span className="optional">optional</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </label>
            <label>
              To <span className="optional">optional</span>
              <input
                type="date"
                value={endDate}
                min={startDate || undefined}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </label>
          </div>
          <div className="form-row">
            <label>
              Currency
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as Currency)}
                disabled={!!trip}
              >
                <option value="EUR">EUR — Euro</option>
                <option value="GBP">GBP — Pound</option>
                <option value="USD">USD — Dollar</option>
              </select>
            </label>
            <label>
              Group budget <span className="optional">optional</span>
              <span className="money-input">
                <span>{currencySymbol(currency)}</span>
                <input
                  inputMode="decimal"
                  placeholder="0.00"
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                />
              </span>
            </label>
          </div>
          {trip && (
            <p className="field-note">
              The currency stays the same so existing expenses keep their
              meaning.
            </p>
          )}
          <ErrorMessage message={error} />
          <div className="modal-actions">
            <button
              type="button"
              className="button secondary"
              onClick={onClose}
            >
              Cancel
            </button>
            <button className="button primary" disabled={busy}>
              {busy ? (
                <Spinner />
              ) : (
                <>
                  {trip ? "Save details" : "Create trip"}
                  <ArrowRight size={16} />
                </>
              )}
            </button>
          </div>
        </fieldset>
      </form>
    </Modal>
  );
}

export function ExpenseForm({
  detail,
  expense,
  onClose,
  onSaved,
}: {
  detail: TripDetail;
  expense?: Expense;
  onClose: () => void;
  onSaved: (detail: TripDetail) => void;
}) {
  const { trip, members, currentMemberId } = detail;
  const [title, setTitle] = useState(expense?.title ?? "");
  const [amount, setAmount] = useState(
    expense ? decimal(expense.totalCents) : "",
  );
  const [category, setCategory] = useState(expense?.category ?? "food");
  const [date, setDate] = useState(expense?.date ?? today());
  const [notes, setNotes] = useState(expense?.notes ?? "");
  const [selected, setSelected] = useState<string[]>(() =>
    members
      .filter(
        (member) => !expense || expense.shares.some((share) => share.memberId === member.id),
      )
      .map((member) => member.id),
  );
  const [splitMode, setSplitMode] = useState<"equal" | "exact">(() => {
    if (!expense) return "equal";
    return equalShares(expense.totalCents, selected).every(
      (share) =>
        expense.shares.find((saved) => saved.memberId === share.memberId)?.amountCents ===
        share.amountCents,
    )
      ? "equal"
      : "exact";
  });
  const [exact, setExact] = useState<Record<string, string>>(
    Object.fromEntries(
      expense?.shares.map((share) => [
        share.memberId,
        decimal(share.amountCents),
      ]) ?? [],
    ),
  );
  const [multiplePayers, setMultiplePayers] = useState(
    (expense?.payments.length ?? 0) > 1,
  );
  const [paidBy, setPaidBy] = useState(
    expense?.payments[0]?.memberId ?? currentMemberId,
  );
  const [paid, setPaid] = useState<Record<string, string>>(
    Object.fromEntries(
      expense?.payments.map((payment) => [
        payment.memberId,
        decimal(payment.amountCents),
      ]) ?? [],
    ),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const totalCents = parseMoney(amount) ?? 0;
  const shares =
    splitMode === "equal"
      ? selected.length
        ? equalShares(totalCents, selected)
        : []
      : selected.map((memberId) => ({
          memberId,
          amountCents: parseMoney(exact[memberId] ?? "") ?? 0,
        }));
  const shareTotal = shares.reduce((sum, share) => sum + share.amountCents, 0);
  const paidTotal = members.reduce(
    (sum, member) => sum + (parseMoney(paid[member.id] ?? "") ?? 0),
    0,
  );

  function changeSplit(mode: "equal" | "exact") {
    if (mode === "exact" && splitMode === "equal")
      setExact(
        Object.fromEntries(
          shares.map((share) => [share.memberId, decimal(share.amountCents)]),
        ),
      );
    setSplitMode(mode);
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      if (parseMoney(amount) === null)
        throw new Error("Enter an amount with at most two decimal places.");
      if (
        splitMode === "exact" &&
        selected.some((id) => parseMoney(exact[id] ?? "") === null)
      )
        throw new Error(
          "Enter each selected person’s exact share, including 0 if they owe nothing.",
        );
      if (
        multiplePayers &&
        members.some(
          (member) =>
            paid[member.id]?.trim() && parseMoney(paid[member.id]) === null,
        )
      )
        throw new Error(
          "Check the amounts paid. Use no more than two decimal places.",
        );
      const input: ExpenseInput = {
        title: title.trim(),
        totalCents,
        category,
        date,
        notes: notes.trim(),
        shares,
        payments: multiplePayers
          ? members
              .map((member) => ({
                memberId: member.id,
                amountCents: parseMoney(paid[member.id] ?? "") ?? 0,
              }))
              .filter((payment) => payment.amountCents > 0)
          : [{ memberId: paidBy, amountCents: totalCents }],
        ...(expense ? { version: expense.version } : {}),
      };
      validateExpenseInput(
        input,
        members.map((member) => member.id),
      );
      setBusy(true);
      onSaved(
        await api<TripDetail>(
          `/trips/${trip.id}/expenses${expense ? `/${expense.id}` : ""}`,
          expense ? "PUT" : "POST",
          input,
        ),
      );
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={expense ? "Edit expense" : "Add a little to the story."}
      subtitle="Who paid, who shared. We’ll take care of the rest."
      onClose={onClose}
      wide
    >
      <form onSubmit={submit}>
        <fieldset disabled={busy}>
          <div className="expense-total">
            <label htmlFor="expense-amount">TOTAL AMOUNT</label>
            <div>
              <span>{currencySymbol(trip.currency)}</span>
              <input
                id="expense-amount"
                autoFocus
                inputMode="decimal"
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
                aria-label="Total amount"
              />
              <span className="currency-code">{trip.currency}</span>
            </div>
          </div>
          <label>
            What was it for?
            <input
              placeholder="Dinner in Montmartre"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              maxLength={120}
            />
          </label>
          <div className="category-picker" aria-label="Expense category">
            {categories.map((item) => (
              <button
                type="button"
                key={item.id}
                className={category === item.id ? "selected" : ""}
                aria-pressed={category === item.id}
                onClick={() => setCategory(item.id)}
              >
                <item.icon size={18} />
                <span>{item.label}</span>
              </button>
            ))}
          </div>
          <div className="form-section-heading">
            <h3>Who paid?</h3>
            <div className="small-segment segmented">
              <button
                type="button"
                aria-pressed={!multiplePayers}
                onClick={() => setMultiplePayers(false)}
              >
                One person
              </button>
              <button
                type="button"
                aria-pressed={multiplePayers}
                onClick={() => {
                  if (!multiplePayers)
                    setPaid({ [paidBy]: decimal(totalCents) });
                  setMultiplePayers(true);
                }}
              >
                Multiple
              </button>
            </div>
          </div>
          {!multiplePayers ? (
            <label className="sr-only-label">
              Paid by
              <select
                aria-label="Paid by"
                value={paidBy}
                onChange={(e) => setPaidBy(e.target.value)}
              >
                {members.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name}
                    {member.id === currentMemberId ? " (you)" : ""}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <div className="allocation-list">
              {members.map((member, index) => (
                <div className="allocation-row" key={member.id}>
                  <span className="person-label">
                    <Avatar name={member.name} index={index} small />
                    <span>
                      {member.name}
                      {member.id === currentMemberId && <small>you</small>}
                    </span>
                  </span>
                  <span className="money-input compact">
                    <span>{currencySymbol(trip.currency)}</span>
                    <input
                      aria-label={`${member.name} paid`}
                      inputMode="decimal"
                      placeholder="0.00"
                      value={paid[member.id] ?? ""}
                      onChange={(e) =>
                        setPaid({ ...paid, [member.id]: e.target.value })
                      }
                    />
                  </span>
                </div>
              ))}
              <AllocationTotal
                value={paidTotal}
                total={totalCents}
                currency={trip.currency}
                verb="paid"
              />
            </div>
          )}
          <div className="form-section-heading">
            <h3>How’s it shared?</h3>
            <div className="small-segment segmented">
              <button
                type="button"
                aria-pressed={splitMode === "equal"}
                onClick={() => changeSplit("equal")}
              >
                Equally
              </button>
              <button
                type="button"
                aria-pressed={splitMode === "exact"}
                onClick={() => changeSplit("exact")}
              >
                Exact amounts
              </button>
            </div>
          </div>
          <p className="field-note split-note">
            {splitMode === "exact"
              ? "Different dishes, different shares. Enter what each person owes."
              : "Choose who’s in. Every cent is split fairly."}
          </p>
          <div className="allocation-list">
            {members.map((member, index) => (
              <div className="allocation-row" key={member.id}>
                <label className="person-label">
                  <input
                    type="checkbox"
                    aria-label={`Include ${member.name}`}
                    checked={selected.includes(member.id)}
                    onChange={(e) =>
                      setSelected(
                        e.target.checked
                          ? members
                              .filter(
                                (m) =>
                                  m.id === member.id || selected.includes(m.id),
                              )
                              .map((m) => m.id)
                          : selected.filter((id) => id !== member.id),
                      )
                    }
                  />
                  <Avatar name={member.name} index={index} small />
                  <span>
                    {member.name}
                    {member.id === currentMemberId && <small>you</small>}
                  </span>
                </label>
                {splitMode === "exact" ? (
                  <span className="money-input compact">
                    <span>{currencySymbol(trip.currency)}</span>
                    <input
                      aria-label={`${member.name} owes`}
                      inputMode="decimal"
                      placeholder="0.00"
                      disabled={!selected.includes(member.id)}
                      value={exact[member.id] ?? ""}
                      onChange={(e) =>
                        setExact({ ...exact, [member.id]: e.target.value })
                      }
                    />
                  </span>
                ) : (
                  <strong
                    className={selected.includes(member.id) ? "" : "muted"}
                  >
                    {formatMoney(
                      shares.find((share) => share.memberId === member.id)
                        ?.amountCents ?? 0,
                      trip.currency,
                    )}
                  </strong>
                )}
              </div>
            ))}
            {splitMode === "exact" && (
              <AllocationTotal
                value={shareTotal}
                total={totalCents}
                currency={trip.currency}
                verb="shared"
              />
            )}
          </div>
          <p className="payment-explainer">
            <Check size={15} />
            Already paid for the group? Your contribution automatically reduces
            what you owe.
          </p>
          <div className="form-row">
            <label>
              Date
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </label>
            <label>
              Note <span className="optional">optional</span>
              <input
                placeholder="A little detail to remember"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={1000}
              />
            </label>
          </div>
          <ErrorMessage message={error} />
          <div className="modal-actions">
            <button
              type="button"
              className="button secondary"
              onClick={onClose}
            >
              Cancel
            </button>
            <button className="button primary" disabled={busy}>
              {busy ? (
                <Spinner />
              ) : (
                <>
                  {expense ? <Check size={17} /> : <Plus size={17} />}
                  {expense ? "Save changes" : "Add expense"}
                </>
              )}
            </button>
          </div>
        </fieldset>
      </form>
    </Modal>
  );
}

function AllocationTotal({
  value,
  total,
  currency,
  verb,
}: {
  value: number;
  total: number;
  currency: Currency;
  verb: string;
}) {
  return (
    <div
      className={`allocation-total${value === total && total > 0 ? " matched" : ""}`}
    >
      <span>
        {formatMoney(value, currency)} {verb}
      </span>
      <strong>
        {value === total && total > 0
          ? "All accounted for"
          : `${formatMoney(Math.abs(total - value), currency)} ${value > total ? "over" : "left"}`}
      </strong>
    </div>
  );
}

export function SettlementForm({
  detail,
  suggestion,
  onClose,
  onSaved,
}: {
  detail: TripDetail;
  suggestion?: SuggestedTransfer;
  onClose: () => void;
  onSaved: (detail: TripDetail) => void;
}) {
  const [from, setFrom] = useState(
    suggestion?.fromMemberId ?? detail.currentMemberId,
  );
  const [to, setTo] = useState(
    suggestion?.toMemberId ??
      detail.members.find((member) => member.id !== detail.currentMemberId)
        ?.id ??
      "",
  );
  const [amount, setAmount] = useState(
    suggestion ? decimal(suggestion.amountCents) : "",
  );
  const [date, setDate] = useState(today());
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    const amountCents = parseMoney(amount);
    if (amountCents === null || amountCents <= 0) {
      setError("Enter a repayment amount greater than zero.");
      return;
    }
    if (from === to) {
      setError("Choose two different people.");
      return;
    }
    setBusy(true);
    try {
      const input: SettlementInput = {
        fromMemberId: from,
        toMemberId: to,
        amountCents,
        date,
        notes: notes.trim(),
      };
      onSaved(
        await api<TripDetail>(
          `/trips/${detail.trip.id}/settlements`,
          "POST",
          input,
        ),
      );
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title="A little more settled."
      subtitle="Record a payment that’s already happened."
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <fieldset disabled={busy}>
          <div className="settlement-note">
            <ArrowRight size={20} />
            <span>
              This records a repayment. Budgetly doesn’t move money between
              accounts.
            </span>
          </div>
          <label>
            Who sent it?
            <select value={from} onChange={(e) => setFrom(e.target.value)}>
              {detail.members.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name}
                  {member.id === detail.currentMemberId ? " (you)" : ""}
                </option>
              ))}
            </select>
          </label>
          <label>
            Who received it?
            <select value={to} onChange={(e) => setTo(e.target.value)} required>
              <option value="" disabled>
                Choose a person
              </option>
              {detail.members
                .filter((member) => member.id !== from)
                .map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name}
                    {member.id === detail.currentMemberId ? " (you)" : ""}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Amount
            <span className="money-input">
              <span>{currencySymbol(detail.trip.currency)}</span>
              <input
                inputMode="decimal"
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </span>
          </label>
          <div className="form-row">
            <label>
              Date
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </label>
            <label>
              Note <span className="optional">optional</span>
              <input
                placeholder="Bank transfer, cash…"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={1000}
              />
            </label>
          </div>
          <ErrorMessage message={error} />
          <div className="modal-actions">
            <button
              type="button"
              className="button secondary"
              onClick={onClose}
            >
              Cancel
            </button>
            <button className="button primary" disabled={busy}>
              {busy ? (
                <Spinner />
              ) : (
                <>
                  <Check size={17} />
                  Record payment
                </>
              )}
            </button>
          </div>
        </fieldset>
      </form>
    </Modal>
  );
}
