import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowDownLeft,
  ArrowRight,
  CalendarDays,
  ChevronDown,
  Compass,
  Heart,
  LayoutGrid,
  LogOut,
  MapPin,
  Plus,
  ReceiptText,
  Settings,
  ShieldCheck,
  Users,
  Wallet,
  X,
} from "lucide-react";
import type {
  AuthSession,
  InvitePreview,
  TripDetail,
  TripSummary,
} from "../shared/types";
import { formatMoney } from "../shared/money";
import { api, ApiError } from "./api";
import Auth from "./Auth";
import TripView from "./TripView";
import ParisScene from "./ParisScene";
import { TripForm } from "./forms";
import { Avatar, dateRange, ErrorMessage, Logo, Modal, Spinner } from "./ui";

export default function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const tripId = location.pathname.match(/^\/trips\/([^/]+)$/)?.[1];
  const inviteToken = location.pathname.match(/^\/invite\/([^/]+)$/)?.[1];
  const tab = new URLSearchParams(location.search).get("tab") ?? "overview";
  const [session, setSession] = useState<AuthSession | null>();
  const [trips, setTrips] = useState<TripSummary[]>([]);
  const [detail, setDetail] = useState<TripDetail | null>(null);
  const [loadingTrips, setLoadingTrips] = useState(true);
  const [error, setError] = useState("");
  const [startupError, setStartupError] = useState("");
  const [dialog, setDialog] = useState<"trip" | "settings" | null>(null);
  const [invitation, setInvitation] = useState<InvitePreview | null>(null);
  const [inviteError, setInviteError] = useState("");

  useEffect(() => {
    let active = true;
    api<AuthSession>("/session")
      .then((result) => {
        if (active) setSession(result);
      })
      .catch((error) => {
        if (!active) return;
        if (error instanceof ApiError && error.status === 401) setSession(null);
        else setStartupError(error.message);
      });
    return () => {
      active = false;
    };
  }, []);

  const refreshTrips = useCallback(async () => {
    try {
      setTrips(await api<TripSummary[]>("/trips"));
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) setSession(null);
      else setError((error as Error).message);
    } finally {
      setLoadingTrips(false);
    }
  }, []);

  useEffect(() => {
    if (session?.user.id) void refreshTrips();
  }, [session?.user.id, refreshTrips]);

  useEffect(() => {
    if (!session?.user.id || !tripId) {
      setDetail(null);
      return;
    }
    let active = true;
    setDetail(null);
    setError("");
    api<TripDetail>(`/trips/${tripId}`)
      .then((result) => {
        if (active) setDetail(result);
      })
      .catch((error) => {
        if (!active) return;
        if (error instanceof ApiError && error.status === 401) setSession(null);
        else setError(error.message);
      });
    return () => {
      active = false;
    };
  }, [tripId, session?.user.id]);

  useEffect(() => {
    if (!inviteToken) {
      setInvitation(null);
      setInviteError("");
      return;
    }
    let active = true;
    api<InvitePreview>(`/invites/${encodeURIComponent(inviteToken)}`)
      .then((result) => {
        if (active) setInvitation(result);
      })
      .catch((error) => {
        if (active) setInviteError(error.message);
      });
    return () => {
      active = false;
    };
  }, [inviteToken]);

  function updateTrip(result: TripDetail) {
    setDetail(result);
    void refreshTrips();
  }
  function authenticated(result: AuthSession) {
    setSession(result);
    setError("");
    setLoadingTrips(true);
    if (!tripId && !inviteToken && location.pathname !== "/") navigate("/");
  }

  if (session === undefined)
    return (
      <div className="boot-screen">
        <Logo />
        {startupError ? (
          <>
            <ErrorMessage message={startupError} />
            <button
              className="button secondary"
              onClick={() => window.location.reload()}
            >
              Try again
            </button>
          </>
        ) : (
          <Spinner />
        )}
      </div>
    );
  if (!session)
    return <Auth onAuth={authenticated} invitation={invitation?.tripName} />;

  const navigation = [
    { id: "overview", label: "Overview", icon: LayoutGrid },
    { id: "expenses", label: "Expenses", icon: ReceiptText },
    { id: "balances", label: "Balances", icon: Wallet },
    { id: "people", label: "The group", icon: Users },
  ];

  return (
    <div className="app-layout">
      <aside className="sidebar">
        <Link className="brand-link" to="/" aria-label="Budgetly home">
          <Logo />
        </Link>
        <div className="workspace-label">
          <span className="workspace-icon">
            <Compass size={19} />
          </span>
          <span>
            Your travel space<small>Good company, good trips</small>
          </span>
        </div>
        <span className="nav-label">WORKSPACE</span>
        <Link
          className={`nav-item${!tripId && !inviteToken ? " active" : ""}`}
          to="/"
        >
          <Compass size={19} />
          My trips<span className="nav-count">{trips.length}</span>
        </Link>
        {tripId && (
          <>
            <span className="nav-label trip-nav-label">THIS TRIP</span>
            {navigation.map((item) => (
              <Link
                key={item.id}
                className={`nav-item${tab === item.id ? " active" : ""}`}
                to={`/trips/${tripId}${item.id === "overview" ? "" : `?tab=${item.id}`}`}
              >
                <item.icon size={18} />
                {item.label}
              </Link>
            ))}
          </>
        )}
        <div className="sidebar-trip-list">
          <div className="nav-label">
            YOUR GETAWAYS
            <button
              className="icon-button"
              aria-label="Create a trip"
              onClick={() => setDialog("trip")}
            >
              <Plus size={16} />
            </button>
          </div>
          {trips.slice(0, 5).map((trip) => (
            <Link
              key={trip.id}
              className={`sidebar-trip${tripId === trip.id ? " selected" : ""}`}
              to={`/trips/${trip.id}`}
            >
              {trip.name}
            </Link>
          ))}
          {!trips.length && (
            <p>
              A new adventure starts
              <br />
              with a little plan.
            </p>
          )}
        </div>
        <div className="sidebar-bottom">
          <div className="sidebar-note">
            <Heart size={19} strokeWidth={1.5} />
            <p>
              Less keeping tabs.
              <br />
              <strong>More making memories.</strong>
            </p>
          </div>
          <button
            className="profile-button"
            onClick={() => setDialog("settings")}
          >
            <Avatar name={session.user.name} small />
            <span>
              {session.user.name}
              <small>Account & privacy</small>
            </span>
            <Settings size={17} />
          </button>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <Link className="mobile-brand" to="/">
            <Logo />
          </Link>
          <span className="topbar-tagline">
            A little less settling up. A lot more getting away.
          </span>
          <div className="topbar-right">
            <span className="privacy-pill">
              <ShieldCheck size={14} />
              Private by design
            </span>
            <button
              className="account-toggle"
              aria-label="Account and privacy settings"
              onClick={() => setDialog("settings")}
            >
              <Avatar name={session.user.name} small />
              <ChevronDown size={14} />
            </button>
          </div>
        </header>
        <main className="page-content" id="main-content">
          {error && (
            <div className="page-error" role="alert">
              <span>{error}</span>
              <button
                className="icon-button"
                aria-label="Dismiss error"
                onClick={() => setError("")}
              >
                <X size={17} />
              </button>
            </div>
          )}
          {inviteToken ? (
            <InviteJoin
              preview={invitation}
              error={inviteError}
              token={inviteToken}
              session={session}
              onJoined={(result) => {
                updateTrip(result);
                navigate(`/trips/${result.trip.id}`);
              }}
            />
          ) : tripId ? (
            detail ? (
              <TripView
                key={detail.trip.id}
                detail={detail}
                tab={tab}
                onChange={updateTrip}
              />
            ) : error ? (
              <div className="empty-state">
                <MapPin size={34} />
                <h2>We couldn’t open this trip.</h2>
                <p>
                  Check the link or ask someone in the group for an invitation.
                </p>
                <Link className="button primary" to="/">
                  Back to my trips
                </Link>
              </div>
            ) : (
              <div className="loading-state">
                <Spinner />
                <span>Getting your trip together…</span>
              </div>
            )
          ) : (
            <>
              <div className="page-heading">
                <div>
                  <span className="eyebrow">YOUR TRAVEL JOURNAL</span>
                  <h1>
                    {trips.length
                      ? `Somewhere good, ${session.user.name.split(" ")[0]}.`
                      : "Your people. Your next adventure."}
                  </h1>
                  <p>
                    {trips.length
                      ? "A home for the places you go and the moments you share."
                      : "Bring everyone together. Leave the awkward money conversations behind."}
                  </p>
                </div>
                <button
                  className="button primary"
                  onClick={() => setDialog("trip")}
                >
                  <Plus size={18} />
                  New trip
                </button>
              </div>
              <div className="trips-section-heading">
                <h2>
                  Your trips{" "}
                  <span className="inline-count">{trips.length}</span>
                </h2>
                <span>Small plans. Great stories.</span>
              </div>
              {loadingTrips ? (
                <div className="loading-state">
                  <Spinner />
                  <span>Finding your adventures…</span>
                </div>
              ) : trips.length ? (
                <div className="trips-grid">
                  {trips.map((trip, index) => (
                    <Link
                      className="trip-card"
                      key={trip.id}
                      to={`/trips/${trip.id}`}
                    >
                      <div className={`trip-card-art art-variant-${index % 3}`}>
                        <ParisScene />
                        <span className="trip-destination">
                          <MapPin size={12} />
                          {trip.destination}
                        </span>
                        <span className="trip-card-arrow">
                          <ArrowRight size={19} />
                        </span>
                      </div>
                      <div className="trip-card-content">
                        <h3>{trip.name}</h3>
                        <p>
                          <CalendarDays size={14} />
                          {dateRange(trip.startDate, trip.endDate)}
                        </p>
                        <div className="trip-card-meta">
                          <span>
                            <Users size={14} />
                            {trip.memberCount}{" "}
                            {trip.memberCount === 1 ? "traveler" : "travelers"}
                          </span>
                          <strong>
                            {formatMoney(trip.totalCents, trip.currency)}
                            <small>group spending</small>
                          </strong>
                        </div>
                        <div
                          className={`trip-card-balance ${trip.balanceCents < 0 ? "negative" : ""}`}
                        >
                          <span>
                            <ArrowDownLeft size={15} />
                            {trip.balanceCents === 0
                              ? "You’re all settled"
                              : trip.balanceCents > 0
                                ? "You’re owed"
                                : "You owe"}
                          </span>
                          {trip.balanceCents !== 0 && (
                            <strong>
                              {formatMoney(
                                Math.abs(trip.balanceCents),
                                trip.currency,
                              )}
                            </strong>
                          )}
                        </div>
                      </div>
                    </Link>
                  ))}
                  <button
                    className="new-trip-card"
                    onClick={() => setDialog("trip")}
                  >
                    <span>
                      <Plus size={23} />
                    </span>
                    <strong>Where to next?</strong>
                    <p>
                      A weekend away.
                      <br />A journey worth sharing.
                    </p>
                  </button>
                </div>
              ) : (
                <section className="first-trip">
                  <div>
                    <span className="eyebrow">
                      THE WORLD IS BETTER TOGETHER
                    </span>
                    <h2>
                      Start with “let’s go.”
                      <br />
                      We’ll handle “who owes?”
                    </h2>
                    <p>
                      Create a trip, add your people, and put every shared
                      expense in its place.
                    </p>
                    <button
                      className="button primary"
                      onClick={() => setDialog("trip")}
                    >
                      Plan our first trip
                      <ArrowRight size={17} />
                    </button>
                  </div>
                  <ParisScene />
                </section>
              )}
              <div className="home-footnote">
                <span className="note-icon">
                  <ShieldCheck size={19} />
                </span>
                <p>
                  <strong>A fair share for every adventure.</strong>
                  <span>
                    Different orders, shared taxis, someone picking up the bill.
                    There’s a place for all of it.
                  </span>
                </p>
              </div>
            </>
          )}
        </main>
        <footer className="app-footer">
          <span>Good trips. Shared fairly.</span>
          <span>
            Made for your people.
            <Heart size={11} />
          </span>
        </footer>
      </div>
      <nav className="mobile-nav" aria-label="Main navigation">
        {tripId ? (
          <>
            <Link to="/" aria-label="My trips">
              <Compass size={20} />
              <span>My trips</span>
            </Link>
            <Link
              className={tab === "expenses" ? "active" : ""}
              to={`/trips/${tripId}?tab=expenses`}
            >
              <ReceiptText size={20} />
              <span>Expenses</span>
            </Link>
            <span className="mobile-add-slot" aria-hidden="true" />
            <Link
              className={tab === "balances" ? "active" : ""}
              to={`/trips/${tripId}?tab=balances`}
            >
              <Wallet size={20} />
              <span>Balances</span>
            </Link>
            <Link
              className={tab === "people" ? "active" : ""}
              to={`/trips/${tripId}?tab=people`}
            >
              <Users size={20} />
              <span>Group</span>
            </Link>
          </>
        ) : (
          <>
            <Link className="active" to="/">
              <Compass size={20} />
              <span>My trips</span>
            </Link>
            <button onClick={() => setDialog("trip")}>
              <Plus size={21} />
              <span>New trip</span>
            </button>
            <button onClick={() => setDialog("settings")}>
              <Settings size={20} />
              <span>Settings</span>
            </button>
          </>
        )}
      </nav>
      {dialog === "trip" && (
        <TripForm
          onClose={() => setDialog(null)}
          onSaved={(result) => {
            updateTrip(result);
            setDialog(null);
            navigate(`/trips/${result.trip.id}`);
          }}
        />
      )}
      {dialog === "settings" && (
        <SettingsDialog
          session={session}
          onClose={() => setDialog(null)}
          onSession={setSession}
          onLogout={() => {
            setSession(null);
            setTrips([]);
            setDialog(null);
            navigate("/");
          }}
        />
      )}
    </div>
  );
}

function SettingsDialog({
  session,
  onClose,
  onSession,
  onLogout,
}: {
  session: AuthSession;
  onClose: () => void;
  onSession: (session: AuthSession) => void;
  onLogout: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function toggleConsent() {
    setBusy(true);
    setError("");
    try {
      onSession(
        await api<AuthSession>("/session", "PATCH", {
          rememberDevice: !session.rememberDevice,
        }),
      );
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function logout() {
    setBusy(true);
    setError("");
    try {
      await api("/auth/logout", "POST", {});
      onLogout();
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title="Your little corner."
      subtitle="Account & privacy"
      onClose={onClose}
    >
      <div className="settings-profile">
        <Avatar name={session.user.name} />
        <div>
          <h3>{session.user.name}</h3>
          <p>{session.user.email}</p>
        </div>
      </div>
      <div className="privacy-setting">
        <ShieldCheck size={22} />
        <div>
          <h3>Remember this device</h3>
          <p>
            {session.rememberDevice
              ? "You’ve allowed a secure, long-lived login cookie for up to one year. Turn it off to return to session-only sign-in."
              : "You’re using a session-only login cookie. Allow a long-lived cookie to stay signed in on this device for up to one year."}
          </p>
          <button
            className="button secondary"
            disabled={busy}
            onClick={toggleConsent}
          >
            {busy ? (
              <Spinner />
            ) : session.rememberDevice ? (
              "Stop remembering this device"
            ) : (
              "Allow & remember this device"
            )}
          </button>
        </div>
      </div>
      <p className="settings-disclosure">
        Login cookies are HttpOnly and Secure on HTTPS. Browsers may shorten
        their lifetime. No analytics or advertising cookies are used.
      </p>
      <ErrorMessage message={error} />
      <div className="modal-actions">
        <button className="button danger-text" onClick={logout} disabled={busy}>
          <LogOut size={16} />
          Sign out
        </button>
        <button className="button primary" onClick={onClose}>
          Done
        </button>
      </div>
    </Modal>
  );
}

function InviteJoin({
  preview,
  error,
  token,
  session,
  onJoined,
}: {
  preview: InvitePreview | null;
  error: string;
  token: string;
  session: AuthSession;
  onJoined: (detail: TripDetail) => void;
}) {
  const [memberId, setMemberId] = useState("");
  const [busy, setBusy] = useState(false);
  const [joinError, setJoinError] = useState("");
  async function join() {
    setBusy(true);
    setJoinError("");
    try {
      onJoined(
        await api<TripDetail>(
          `/invites/${encodeURIComponent(token)}/join`,
          "POST",
          memberId ? { memberId } : {},
        ),
      );
    } catch (error) {
      setJoinError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="invite-page">
      <span className="invite-icon">
        <Users size={28} />
      </span>
      <span className="eyebrow">BETTER WITH YOU IN IT</span>
      <h1>
        {preview
          ? `Let’s go to ${preview.destination}.`
          : error
            ? "This invitation isn’t available."
            : "Opening your invitation…"}
      </h1>
      {preview && (
        <>
          <p>
            You’re invited to <strong>{preview.tripName}</strong>. Join the
            group to see expenses and share your part of the story.
          </p>
          {preview.availableMembers.length > 0 && (
            <label>
              Already added to the group?
              <select
                value={memberId}
                onChange={(e) => setMemberId(e.target.value)}
              >
                <option value="">
                  Join as {session.user.name} (new member)
                </option>
                {preview.availableMembers.map((member) => (
                  <option key={member.id} value={member.id}>
                    I’m {member.name}
                  </option>
                ))}
              </select>
              <small>
                Choose your existing name to keep all your previous expenses.
              </small>
            </label>
          )}
          <ErrorMessage message={joinError} />
          <button className="button primary" onClick={join} disabled={busy}>
            {busy ? (
              <Spinner />
            ) : (
              <>
                Join the adventure
                <ArrowRight size={17} />
              </>
            )}
          </button>
        </>
      )}
      <ErrorMessage message={error} />
      <Link className="text-link" to="/">
        Back to my trips
      </Link>
    </section>
  );
}
