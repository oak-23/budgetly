import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronRight,
  CircleCheck,
  Copy,
  Ellipsis,
  Link2,
  MapPin,
  Pencil,
  PiggyBank,
  Plus,
  ReceiptText,
  Search,
  Share2,
  Trash2,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import type {
  Category,
  Expense,
  Settlement,
  SuggestedTransfer,
  TripDetail,
} from "../shared/types";
import { computeBalances, formatMoney, simplifyDebts } from "../shared/money";
import { api } from "./api";
import { ExpenseForm, SettlementForm, TripForm } from "./forms";
import {
  Avatar,
  categories,
  CategoryIcon,
  dateLabel,
  dateRange,
  ErrorMessage,
  Modal,
  Spinner,
} from "./ui";
import ParisScene from "./ParisScene";

export default function TripView({
  detail,
  tab,
  onChange,
}: {
  detail: TripDetail;
  tab: string;
  onChange: (detail: TripDetail) => void;
}) {
  const { trip, members, expenses, settlements, currentMemberId } = detail;
  const [modal, setModal] = useState<
    "expense" | "settle" | "member" | "share" | "edit-trip" | null
  >(null);
  const [selectedExpense, setSelectedExpense] = useState<Expense | null>(null);
  const [editingExpense, setEditingExpense] = useState<Expense | undefined>();
  const [suggestion, setSuggestion] = useState<SuggestedTransfer | undefined>();
  const [deleteExpense, setDeleteExpense] = useState<Expense | null>(null);
  const [deleteSettlement, setDeleteSettlement] = useState<Settlement | null>(
    null,
  );
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Category | "all">("all");
  const balances = useMemo(
    () =>
      computeBalances(
        members.map((member) => member.id),
        expenses,
        settlements,
      ),
    [members, expenses, settlements],
  );
  const transfers = useMemo(() => simplifyDebts(balances), [balances]);
  const own = balances.find((balance) => balance.memberId === currentMemberId)!;
  const total = expenses.reduce((sum, expense) => sum + expense.totalCents, 0);
  const sortedExpenses = [...expenses].sort(
    (a, b) =>
      b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
  );
  const filteredExpenses = sortedExpenses.filter(
    (expense) =>
      (filter === "all" || expense.category === filter) &&
      `${expense.title} ${expense.notes}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const personName = (id: string) =>
    members.find((member) => member.id === id)?.name ?? "Traveler";
  const categoryTotals = categories
    .map((category) => ({
      ...category,
      total: expenses
        .filter((expense) => expense.category === category.id)
        .reduce((sum, expense) => sum + expense.totalCents, 0),
    }))
    .filter((category) => category.total > 0)
    .sort((a, b) => b.total - a.total);

  function saved(result: TripDetail) {
    onChange(result);
    setModal(null);
    setEditingExpense(undefined);
    setSelectedExpense(null);
  }
  function openExpense() {
    setEditingExpense(undefined);
    setModal("expense");
  }
  function recordPayment(transfer?: SuggestedTransfer) {
    setSuggestion(transfer);
    setModal("settle");
  }
  const money = (value: number) => formatMoney(value, trip.currency);

  return (
    <>
      <Link className="breadcrumb" to="/">
        <ArrowLeft size={14} />
        My trips<span>/</span>
        {trip.destination.split(",")[0]}
      </Link>
      <div className="page-heading trip-heading">
        <div>
          <div className="trip-title-line">
            <h1>{trip.name}</h1>
            <button
              className="icon-button trip-options"
              aria-label="Edit trip details"
              onClick={() => setModal("edit-trip")}
            >
              <Ellipsis size={22} />
            </button>
          </div>
          <div className="trip-subtitle">
            <span>
              <MapPin size={14} />
              {trip.destination}
            </span>
            <i />
            <span>
              <CalendarDays size={14} />
              {dateRange(trip.startDate, trip.endDate)}
            </span>
          </div>
        </div>
        <div className="trip-header-actions">
          <button
            className="button secondary"
            onClick={() => setModal("share")}
          >
            <Link2 size={16} />
            Invite friends
          </button>
          <button className="button primary desktop-add" onClick={openExpense}>
            <Plus size={18} />
            Add expense
          </button>
        </div>
      </div>
      <div className="trip-local-nav">
        <div>
          {[
            { id: "overview", title: "Overview" },
            { id: "expenses", title: "Expenses" },
            { id: "balances", title: "Balances" },
            { id: "people", title: "The group" },
          ].map((item) => (
            <Link
              className={tab === item.id ? "active" : ""}
              key={item.id}
              to={`/trips/${trip.id}${item.id === "overview" ? "" : `?tab=${item.id}`}`}
            >
              {item.title}
              {item.id === "expenses" && <span>{expenses.length}</span>}
            </Link>
          ))}
        </div>
        <Link
          className="group-preview"
          aria-label="View the group"
          to={`/trips/${trip.id}?tab=people`}
        >
          <span className="avatar-stack">
            {members.slice(0, 3).map((member, index) => (
              <Avatar key={member.id} name={member.name} index={index} small />
            ))}
          </span>
          <span>
            {members.length} {members.length === 1 ? "traveler" : "travelers"}
          </span>
        </Link>
      </div>

      {tab === "overview" && (
        <>
          <section className="trip-banner">
            <div>
              <span className="eyebrow">THE ART OF GOING TOGETHER</span>
              <h2>
                {trip.destination.toLowerCase().includes("paris")
                  ? "Paris looks good on us."
                  : "Good company. Great adventures."}
              </h2>
              <p>
                Here for the memories.
                <br />
                We’ll keep the little things balanced.
              </p>
              <span className="banner-tag">
                <span className="status-dot" />
                All your shared moments, in one place
              </span>
            </div>
            <ParisScene />
          </section>
          <div className="stats-grid">
            <div className="stat-card">
              <div className="stat-label">
                <span>Trip spending</span>
                <span className="stat-icon">
                  <ReceiptText size={17} />
                </span>
              </div>
              <strong className="stat-value">{money(total)}</strong>
              <span className="stat-footnote">
                {expenses.length} shared{" "}
                {expenses.length === 1 ? "expense" : "expenses"}
                <span className="currency-tag">{trip.currency}</span>
              </span>
            </div>
            <Link
              to={`/trips/${trip.id}?tab=balances`}
              className={`stat-card balance-stat${own.balanceCents < 0 ? " balance-negative" : ""}`}
            >
              <div className="stat-label">
                <span>
                  {own.balanceCents === 0
                    ? "Your balance"
                    : own.balanceCents > 0
                      ? "You’re owed"
                      : "You owe"}
                </span>
                <span className="stat-icon">
                  {own.balanceCents < 0 ? (
                    <ArrowUpRight size={18} />
                  ) : (
                    <ArrowDownLeft size={18} />
                  )}
                </span>
              </div>
              <strong className="stat-value">
                {money(Math.abs(own.balanceCents))}
              </strong>
              <span className="stat-footnote">
                {own.balanceCents === 0
                  ? "All square. All good."
                  : "Payments already included"}
                <ArrowRight size={15} />
              </span>
            </Link>
            <button
              className="stat-card budget-stat"
              onClick={() => setModal("edit-trip")}
            >
              <div className="stat-label">
                <span>
                  {trip.budgetCents
                    ? total > trip.budgetCents
                      ? "Over group budget"
                      : "Group budget left"
                    : "A little room to plan"}
                </span>
                <span className="stat-icon">
                  <PiggyBank size={18} />
                </span>
              </div>
              <strong
                className={`stat-value${trip.budgetCents && total > trip.budgetCents ? " amount-negative" : ""}`}
              >
                {trip.budgetCents
                  ? money(Math.abs(trip.budgetCents - total))
                  : "Your pace."}
              </strong>
              {trip.budgetCents ? (
                <span className="budget-progress">
                  <span
                    style={{
                      width: `${Math.min(100, (total / trip.budgetCents) * 100)}%`,
                    }}
                  />
                </span>
              ) : null}
              <span className="stat-footnote">
                {trip.budgetCents
                  ? `of ${money(trip.budgetCents)} group budget`
                  : "Set an optional group budget"}
                <Pencil size={13} />
              </span>
            </button>
          </div>
          <div className="overview-grid">
            <section className="panel expenses-panel">
              <div className="panel-heading">
                <div>
                  <h2>The latest little things</h2>
                  <p>Your shared expenses, as they happen.</p>
                </div>
                <Link
                  className="text-link"
                  to={`/trips/${trip.id}?tab=expenses`}
                >
                  View all
                  <ArrowRight size={14} />
                </Link>
              </div>
              {expenses.length ? (
                <ExpenseList
                  expenses={sortedExpenses.slice(0, 5)}
                  detail={detail}
                  onOpen={setSelectedExpense}
                />
              ) : (
                <div className="empty-expenses">
                  <span className="empty-icon">
                    <ReceiptText size={27} />
                  </span>
                  <h3>The first café is on someone.</h3>
                  <p>
                    When it happens, add it here.
                    <br />
                    Everyone’s fair share follows.
                  </p>
                  <button className="button secondary" onClick={openExpense}>
                    <Plus size={16} />
                    Add your first expense
                  </button>
                </div>
              )}
              <div className="panel-bottom-note">
                <CircleCheck size={13} />
                Only people in this trip can see these expenses.
              </div>
            </section>
            <div className="overview-aside">
              <section className="panel category-panel">
                <div className="panel-heading">
                  <div>
                    <h2>Where it’s going</h2>
                    <p>A little perspective on your spending.</p>
                  </div>
                  <span className="small-icon">
                    <PiggyBank size={19} />
                  </span>
                </div>
                {categoryTotals.length ? (
                  <div className="category-breakdown">
                    {categoryTotals.map((category) => (
                      <div key={category.id}>
                        <div className="category-breakdown-label">
                          <span>
                            <category.icon size={15} />
                            {category.label}
                          </span>
                          <strong>{money(category.total)}</strong>
                        </div>
                        <div
                          className={`category-bar category-bar-${category.id}`}
                        >
                          <span
                            style={{
                              width: `${(category.total / total) * 100}%`,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="category-empty">
                    <span className="empty-bars">
                      <i />
                      <i />
                      <i />
                      <i />
                      <i />
                    </span>
                    <p>
                      Little moments add up.
                      <br />
                      See your spending take shape here.
                    </p>
                  </div>
                )}
              </section>
              <section className="together-card">
                <div>
                  <span className="eyebrow">THE BEST PART OF THE TRIP</span>
                  <h3>Your kind of people.</h3>
                </div>
                <div className="together-people">
                  {members.slice(0, 4).map((member, index) => (
                    <Avatar key={member.id} name={member.name} index={index} />
                  ))}
                  <button
                    className="avatar add-avatar"
                    aria-label="Add a person"
                    onClick={() => setModal("member")}
                  >
                    <Plus size={18} />
                  </button>
                </div>
                <p>
                  {members.length === 1
                    ? "Great trips aren’t a solo spreadsheet. Add your people and start sharing."
                    : `${members.length} travelers. One shared story. Every contribution accounted for.`}
                </p>
                <Link className="text-link" to={`/trips/${trip.id}?tab=people`}>
                  Meet the group
                  <ArrowRight size={14} />
                </Link>
              </section>
            </div>
          </div>
        </>
      )}

      {tab === "expenses" && (
        <section className="panel full-expenses">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">EVERY LITTLE MOMENT</span>
              <h2>Shared expenses</h2>
              <p>
                {money(total)} spent together, across {expenses.length}{" "}
                {expenses.length === 1 ? "expense" : "expenses"}.
              </p>
            </div>
            <button className="button secondary" onClick={openExpense}>
              <Plus size={16} />
              Add expense
            </button>
          </div>
          <div className="expense-filters">
            <label className="search-input">
              <Search size={17} />
              <input
                aria-label="Search expenses"
                placeholder="Find a little something…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <div className="filter-chips">
              <button
                aria-pressed={filter === "all"}
                onClick={() => setFilter("all")}
              >
                All expenses
              </button>
              {categories.map((category) => (
                <button
                  key={category.id}
                  aria-pressed={filter === category.id}
                  onClick={() => setFilter(category.id)}
                >
                  <category.icon size={14} />
                  {category.label}
                </button>
              ))}
            </div>
          </div>
          {filteredExpenses.length ? (
            <ExpenseList
              expenses={filteredExpenses}
              detail={detail}
              onOpen={setSelectedExpense}
            />
          ) : (
            <div className="empty-state">
              <ReceiptText size={30} />
              <h3>
                {expenses.length
                  ? "No matching moments."
                  : "A blank page. A good beginning."}
              </h3>
              <p>
                {expenses.length
                  ? "Try a different search or category."
                  : "Add your first shared expense to get started."}
              </p>
              {expenses.length ? (
                <button
                  className="button secondary"
                  onClick={() => {
                    setSearch("");
                    setFilter("all");
                  }}
                >
                  Clear filters
                </button>
              ) : (
                <button className="button primary" onClick={openExpense}>
                  <Plus size={16} />
                  Add expense
                </button>
              )}
            </div>
          )}
        </section>
      )}

      {tab === "balances" && (
        <>
          <div
            className={`balance-banner${own.balanceCents < 0 ? " balance-banner-owed" : ""}`}
          >
            <span className="balance-banner-icon">
              <Wallet size={26} />
            </span>
            <div>
              <span className="eyebrow">YOUR SIDE OF THE STORY</span>
              <h2>
                {own.balanceCents === 0
                  ? "All square. Breathe easy."
                  : `${own.balanceCents > 0 ? "You’re owed" : "You owe"} ${money(Math.abs(own.balanceCents))}.`}
              </h2>
              <p>
                Everything you’ve paid, minus your share. Recorded repayments
                are included.
              </p>
            </div>
            <button
              className="button primary"
              onClick={() => recordPayment()}
              disabled={members.length < 2}
            >
              <ArrowRight size={16} />
              Record repayment
            </button>
          </div>
          <div className="balances-grid">
            <section className="panel">
              <div className="panel-heading">
                <div>
                  <h2>Everyone’s fair share</h2>
                  <p>
                    Green means money coming back. Amber means a little to send.
                  </p>
                </div>
                <Users size={20} className="muted" />
              </div>
              <div className="balance-table">
                <div className="balance-table-header">
                  <span>Traveler</span>
                  <span>Paid</span>
                  <span>Share</span>
                  <span>Balance</span>
                </div>
                {members.map((member, index) => {
                  const balance = balances.find(
                    (row) => row.memberId === member.id,
                  )!;
                  return (
                    <div className="balance-row" key={member.id}>
                      <span className="person-label">
                        <Avatar name={member.name} index={index} small />
                        <span>
                          {member.name}
                          {member.id === currentMemberId && <small>you</small>}
                        </span>
                      </span>
                      <span className="paid-column">
                        {money(balance.paidCents)}
                      </span>
                      <span className="share-column">
                        {money(balance.owedCents)}
                      </span>
                      <strong
                        className={
                          balance.balanceCents < 0
                            ? "amount-negative"
                            : balance.balanceCents > 0
                              ? "amount-positive"
                              : "muted"
                        }
                      >
                        {balance.balanceCents > 0
                          ? "+"
                          : balance.balanceCents < 0
                            ? "−"
                            : ""}
                        {money(Math.abs(balance.balanceCents))}
                        <small>
                          {balance.balanceCents > 0
                            ? "gets back"
                            : balance.balanceCents < 0
                              ? "owes"
                              : "settled"}
                        </small>
                      </strong>
                      <span className="mobile-balance-detail">
                        Paid {money(balance.paidCents)} · Share{" "}
                        {money(balance.owedCents)}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div className="panel-bottom-note">
                <CircleCheck size={13} />
                Your own share is already deducted from what you paid.
              </div>
            </section>
            <section className="panel settlement-suggestions">
              <div className="panel-heading">
                <div>
                  <h2>A simpler way to settle</h2>
                  <p>Fewer transfers. Same fair result.</p>
                </div>
              </div>
              {transfers.length ? (
                <div className="transfer-list">
                  {transfers.map((transfer) => (
                    <div
                      className="transfer-row"
                      key={`${transfer.fromMemberId}-${transfer.toMemberId}`}
                    >
                      <div className="transfer-people">
                        <span>{personName(transfer.fromMemberId)}</span>
                        <ArrowRight size={14} />
                        <span>{personName(transfer.toMemberId)}</span>
                      </div>
                      <div>
                        <strong>{money(transfer.amountCents)}</strong>
                        <button
                          className="text-link"
                          onClick={() => recordPayment(transfer)}
                        >
                          Record
                          <ChevronRight size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="all-settled">
                  <span>
                    <Check size={25} />
                  </span>
                  <h3>Nothing between you.</h3>
                  <p>
                    No outstanding balances.
                    <br />
                    Just the next good memory.
                  </p>
                </div>
              )}
              <p className="settlement-disclaimer">
                Suggestions simplify everyone’s net balance. They don’t change
                what each person spent.
              </p>
            </section>
          </div>
          <section className="panel repayments-panel">
            <div className="panel-heading">
              <div>
                <h2>A little more settled</h2>
                <p>Payments your group has recorded.</p>
              </div>
              {members.length > 1 && (
                <button className="text-link" onClick={() => recordPayment()}>
                  Record a payment
                  <Plus size={15} />
                </button>
              )}
            </div>
            {settlements.length ? (
              [...settlements]
                .sort(
                  (a, b) =>
                    b.date.localeCompare(a.date) ||
                    b.createdAt.localeCompare(a.createdAt),
                )
                .map((settlement) => (
                  <div className="repayment-row" key={settlement.id}>
                    <span className="repayment-icon">
                      <ArrowUpRight size={18} />
                    </span>
                    <div>
                      <strong>
                        {personName(settlement.fromMemberId)}
                        <ArrowRight size={14} />
                        {personName(settlement.toMemberId)}
                      </strong>
                      <p>
                        {dateLabel(settlement.date)}
                        {settlement.notes ? ` · ${settlement.notes}` : ""}
                      </p>
                    </div>
                    <strong>{money(settlement.amountCents)}</strong>
                    <button
                      className="icon-button"
                      aria-label={`Remove repayment from ${personName(settlement.fromMemberId)} to ${personName(settlement.toMemberId)}`}
                      onClick={() => setDeleteSettlement(settlement)}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))
            ) : (
              <div className="repayment-empty">
                No repayments yet. When someone sends money, record it here.
              </div>
            )}
          </section>
        </>
      )}

      {tab === "people" && (
        <>
          <div className="section-heading">
            <div>
              <span className="eyebrow">GOOD COMPANY, CLEAR BALANCES</span>
              <h2>The people who make the trip.</h2>
              <p>Add someone now; they can claim their place when they join.</p>
            </div>
            <button
              className="button primary"
              onClick={() => setModal("member")}
            >
              <UserPlus size={17} />
              Add a person
            </button>
          </div>
          <div className="people-grid">
            {members.map((member, index) => {
              const balance = balances.find(
                (row) => row.memberId === member.id,
              )!;
              return (
                <article className="person-card" key={member.id}>
                  <div className="person-card-top">
                    <Avatar name={member.name} index={index} />
                    <span
                      className={
                        member.userId ? "member-status joined" : "member-status"
                      }
                    >
                      {member.userId ? (
                        <>
                          <span className="status-dot" />
                          Joined
                        </>
                      ) : (
                        "Tracked member"
                      )}
                    </span>
                  </div>
                  <h3>
                    {member.name}
                    {member.id === currentMemberId && (
                      <span className="you-tag">you</span>
                    )}
                  </h3>
                  <p>
                    {member.userId
                      ? "Part of the shared adventure."
                      : "Expenses tracked. Invite them to join."}
                  </p>
                  <div className="person-card-balance">
                    <span>
                      {balance.balanceCents === 0
                        ? "All settled"
                        : balance.balanceCents > 0
                          ? "Gets back"
                          : "Owes"}
                    </span>
                    <strong
                      className={
                        balance.balanceCents < 0
                          ? "amount-negative"
                          : balance.balanceCents > 0
                            ? "amount-positive"
                            : "muted"
                      }
                    >
                      {money(Math.abs(balance.balanceCents))}
                    </strong>
                  </div>
                </article>
              );
            })}
            <button
              className="new-person-card"
              onClick={() => setModal("member")}
            >
              <span>
                <UserPlus size={25} />
              </span>
              <strong>Room for one more.</strong>
              <p>Add a friend to your trip.</p>
            </button>
          </div>
          <div className="group-invite-banner">
            <span>
              <Link2 size={22} />
            </span>
            <div>
              <h3>Good things are better shared.</h3>
              <p>
                Send a private link so your friends can see and add expenses.
              </p>
            </div>
            <button
              className="button secondary"
              onClick={() => setModal("share")}
            >
              Get invite link
              <ArrowRight size={15} />
            </button>
          </div>
        </>
      )}
      {!["overview", "expenses", "balances", "people"].includes(tab) && (
        <div className="empty-state">
          <h2>This page took a detour.</h2>
          <Link className="button primary" to={`/trips/${trip.id}`}>
            Back to the trip
          </Link>
        </div>
      )}
      <button
        className="floating-add"
        aria-label="Add expense"
        onClick={openExpense}
      >
        <Plus size={24} />
      </button>
      {modal === "expense" && (
        <ExpenseForm
          detail={detail}
          expense={editingExpense}
          onClose={() => setModal(null)}
          onSaved={saved}
        />
      )}
      {modal === "settle" && (
        <SettlementForm
          detail={detail}
          suggestion={suggestion}
          onClose={() => setModal(null)}
          onSaved={saved}
        />
      )}
      {modal === "edit-trip" && (
        <TripForm trip={trip} onClose={() => setModal(null)} onSaved={saved} />
      )}
      {modal === "member" && (
        <MemberForm
          detail={detail}
          onClose={() => setModal(null)}
          onSaved={saved}
        />
      )}
      {modal === "share" && (
        <ShareModal
          tripId={trip.id}
          tripName={trip.name}
          onClose={() => setModal(null)}
        />
      )}
      {selectedExpense && (
        <Modal
          title={selectedExpense.title}
          subtitle={`${dateLabel(selectedExpense.date, { day: "numeric", month: "long", year: "numeric" })} · ${categories.find((category) => category.id === selectedExpense.category)!.label}`}
          onClose={() => setSelectedExpense(null)}
        >
          <div className="expense-detail-total">
            <CategoryIcon category={selectedExpense.category} />
            <strong>{money(selectedExpense.totalCents)}</strong>
            <span>{trip.currency}</span>
          </div>
          {selectedExpense.notes && (
            <p className="expense-detail-note">{selectedExpense.notes}</p>
          )}
          <div className="detail-allocations">
            <h3>Paid for the group</h3>
            {selectedExpense.payments.map((payment) => (
              <div key={payment.memberId}>
                <span>{personName(payment.memberId)}</span>
                <strong>{money(payment.amountCents)}</strong>
              </div>
            ))}
            <h3>Everyone’s share</h3>
            {selectedExpense.shares.map((share) => (
              <div key={share.memberId}>
                <span>
                  {personName(share.memberId)}
                  {share.memberId === currentMemberId ? " (you)" : ""}
                </span>
                <strong>{money(share.amountCents)}</strong>
              </div>
            ))}
          </div>
          <div className="modal-actions">
            <button
              className="button danger-text"
              onClick={() => {
                setDeleteExpense(selectedExpense);
                setSelectedExpense(null);
              }}
            >
              <Trash2 size={16} />
              Delete
            </button>
            <button
              className="button primary"
              onClick={() => {
                setEditingExpense(selectedExpense);
                setSelectedExpense(null);
                setModal("expense");
              }}
            >
              <Pencil size={16} />
              Edit expense
            </button>
          </div>
        </Modal>
      )}
      {deleteExpense && (
        <DeleteConfirm
          title="Remove this expense?"
          description={`“${deleteExpense.title}” will be removed and everyone’s balance recalculated.`}
          onClose={() => setDeleteExpense(null)}
          onDelete={async () => {
            onChange(
              await api<TripDetail>(
                `/trips/${trip.id}/expenses/${deleteExpense.id}`,
                "DELETE",
              ),
            );
            setDeleteExpense(null);
          }}
        />
      )}
      {deleteSettlement && (
        <DeleteConfirm
          title="Remove this repayment?"
          description={`${money(deleteSettlement.amountCents)} from ${personName(deleteSettlement.fromMemberId)} to ${personName(deleteSettlement.toMemberId)} will be removed. The balance will become outstanding again.`}
          onClose={() => setDeleteSettlement(null)}
          onDelete={async () => {
            onChange(
              await api<TripDetail>(
                `/trips/${trip.id}/settlements/${deleteSettlement.id}`,
                "DELETE",
              ),
            );
            setDeleteSettlement(null);
          }}
        />
      )}
    </>
  );
}

function ExpenseList({
  expenses,
  detail,
  onOpen,
}: {
  expenses: Expense[];
  detail: TripDetail;
  onOpen: (expense: Expense) => void;
}) {
  return (
    <div className="expense-list">
      {expenses.map((expense) => {
        const paid =
          expense.payments.find(
            (payment) => payment.memberId === detail.currentMemberId,
          )?.amountCents ?? 0;
        const owed =
          expense.shares.find(
            (share) => share.memberId === detail.currentMemberId,
          )?.amountCents ?? 0;
        const net = paid - owed;
        const payer = detail.members.find(
          (member) => member.id === expense.payments[0].memberId,
        )!;
        return (
          <button
            className="expense-row"
            key={expense.id}
            onClick={() => onOpen(expense)}
          >
            <CategoryIcon category={expense.category} />
            <span className="expense-row-description">
              <strong>{expense.title}</strong>
              <span>
                {payer.id === detail.currentMemberId ? "You" : payer.name}
                {expense.payments.length > 1
                  ? ` + ${expense.payments.length - 1}`
                  : ""}{" "}
                paid<span className="expense-date-divider">·</span>
                {dateLabel(expense.date)}
              </span>
            </span>
            <span className="expense-row-amount">
              <strong>
                {formatMoney(expense.totalCents, detail.trip.currency)}
              </strong>
              <span
                className={
                  net > 0
                    ? "amount-positive"
                    : net < 0
                      ? "amount-negative"
                      : "muted"
                }
              >
                {net === 0
                  ? owed === 0
                    ? "not in your split"
                    : "your part is paid"
                  : `${net > 0 ? "you lent" : "you owe"} ${formatMoney(Math.abs(net), detail.trip.currency)}`}
              </span>
            </span>
            <ChevronRight size={15} className="expense-chevron" />
          </button>
        );
      })}
    </div>
  );
}

function MemberForm({
  detail,
  onClose,
  onSaved,
}: {
  detail: TripDetail;
  onClose: () => void;
  onSaved: (detail: TripDetail) => void;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      onSaved(
        await api<TripDetail>(`/trips/${detail.trip.id}/members`, "POST", {
          name: name.trim(),
        }),
      );
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title="One more good person."
      subtitle="Track their share now. They can join the app later."
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <label>
          Their name
          <input
            autoFocus
            placeholder="A friend, a travel buddy…"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={60}
            required
            disabled={busy}
          />
        </label>
        <p className="field-note">
          No email needed. When you share an invite, they can select this name
          and keep their existing expenses.
        </p>
        <ErrorMessage message={error} />
        <div className="modal-actions">
          <button type="button" className="button secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="button primary" disabled={busy}>
            {busy ? (
              <Spinner />
            ) : (
              <>
                <UserPlus size={16} />
                Add to the group
              </>
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function ShareModal({
  tripId,
  tripName,
  onClose,
}: {
  tripId: string;
  tripName: string;
  onClose: () => void;
}) {
  const [url, setUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    api<{ token: string }>(`/trips/${tripId}/invite`)
      .then((result) => {
        if (active) setUrl(`${window.location.origin}/invite/${result.token}`);
      })
      .catch((error) => {
        if (active) setError(error.message);
      });
    return () => {
      active = false;
    };
  }, [tripId]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setError("");
    } catch {
      setError(
        "Copy the link from the field above, then send it to your group.",
      );
    }
  }
  async function share() {
    try {
      await navigator.share({
        title: `Join ${tripName} on Budgetly`,
        text: "A good trip starts with good company.",
        url,
      });
    } catch (error) {
      if ((error as Error).name !== "AbortError")
        setError("Sharing wasn’t available. Copy the link instead.");
    }
  }
  return (
    <Modal
      title="Better with your people."
      subtitle={`Invite friends to ${tripName}.`}
      onClose={onClose}
    >
      <div className="share-illustration">
        <Users size={36} />
      </div>
      <p className="share-description">
        Everyone with this private link can join, see expenses, and help keep
        the trip balanced. Only share it with your group.
      </p>
      {url ? (
        <>
          <label>
            Private invite link
            <input readOnly value={url} onFocus={(e) => e.target.select()} />
          </label>
          <div className="share-buttons">
            <button className="button primary" onClick={copy}>
              {copied ? <Check size={17} /> : <Copy size={17} />}
              {copied ? "Link copied" : "Copy invite link"}
            </button>
            {typeof navigator.share === "function" && (
              <button className="button secondary" onClick={share}>
                <Share2 size={16} />
                Share
              </button>
            )}
          </div>
        </>
      ) : (
        !error && (
          <div className="loading-state">
            <Spinner />
          </div>
        )
      )}
      <ErrorMessage message={error} />
    </Modal>
  );
}

function DeleteConfirm({
  title,
  description,
  onClose,
  onDelete,
}: {
  title: string;
  description: string;
  onClose: () => void;
  onDelete: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function remove() {
    setBusy(true);
    setError("");
    try {
      await onDelete();
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={title} onClose={onClose}>
      <p className="delete-description">{description}</p>
      <ErrorMessage message={error} />
      <div className="modal-actions">
        <button className="button secondary" onClick={onClose} disabled={busy}>
          Keep it
        </button>
        <button className="button danger" onClick={remove} disabled={busy}>
          {busy ? (
            <Spinner />
          ) : (
            <>
              <Trash2 size={16} />
              Remove
            </>
          )}
        </button>
      </div>
    </Modal>
  );
}
