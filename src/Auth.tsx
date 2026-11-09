import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  LockKeyhole,
  SlidersHorizontal,
  Users,
  Wallet,
} from "lucide-react";
import type { AuthSession } from "../shared/types";
import { api } from "./api";
import { ErrorMessage, Logo, Spinner } from "./ui";
import ParisScene from "./ParisScene";

export default function Auth({
  onAuth,
  invitation,
}: {
  onAuth: (session: AuthSession) => void;
  invitation?: string;
}) {
  const [mode, setMode] = useState<"register" | "login">("register");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberDevice, setRememberDevice] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const session = await api<AuthSession>(`/auth/${mode}`, "POST", {
        name,
        email,
        password,
        rememberDevice,
      });
      onAuth(session);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="welcome-page">
      <header className="welcome-header">
        <Logo />
        <span>GOOD COMPANY. CLEAR BALANCES.</span>
        <a href="#account">
          Let’s get away <ArrowRight size={16} />
        </a>
      </header>
      <main className="welcome-main">
        <section className="welcome-story">
          <span className="eyebrow">
            <span className="status-dot" /> A LITTLE LESS MATH. A LOT MORE
            MEMORIES.
          </span>
          <h1>
            Good trips.
            <br />
            <span>Shared fairly.</span>
          </h1>
          <p className="welcome-intro">
            From the first café to the last taxi. Keep your group’s expenses in
            one place, and the money out of the way.
          </p>
          <div className="welcome-art">
            <ParisScene />
            <div className="art-caption">
              <span className="tiny-line" /> PARIS IS ALWAYS A GOOD IDEA{" "}
              <span className="tiny-line" />
            </div>
            <div className="art-note">
              <span className="note-icon">
                <Check size={19} />
              </span>
              <div>
                <strong>More together. Less “who owes who?”</strong>
                <span>Every share, beautifully sorted.</span>
              </div>
            </div>
          </div>
          <div className="welcome-features">
            <div>
              <SlidersHorizontal size={19} />
              <span>
                Your food.
                <br />
                <strong>Your exact share.</strong>
              </span>
            </div>
            <div>
              <Wallet size={19} />
              <span>
                One bill.
                <br />
                <strong>Multiple payers.</strong>
              </span>
            </div>
            <div>
              <Users size={19} />
              <span>
                Everyone in.
                <br />
                <strong>Nothing awkward.</strong>
              </span>
            </div>
          </div>
        </section>
        <section className="account-card" id="account">
          <span className="eyebrow">YOUR NEXT ADVENTURE</span>
          <h2>
            {invitation
              ? `You’re invited to ${invitation}.`
              : mode === "register"
                ? "Make room for the good stuff."
                : "Welcome back, explorer."}
          </h2>
          <p>
            {invitation
              ? "Sign in or create an account to join your people."
              : mode === "register"
                ? "A fresh start for you and your travel crew."
                : "Your trips and your people, right where you left them."}
          </p>
          <div className="segmented auth-segment" aria-label="Account access">
            <button
              type="button"
              aria-pressed={mode === "register"}
              onClick={() => {
                setMode("register");
                setError("");
              }}
            >
              Create account
            </button>
            <button
              type="button"
              aria-pressed={mode === "login"}
              onClick={() => {
                setMode("login");
                setError("");
              }}
            >
              Sign in
            </button>
          </div>
          <form onSubmit={submit}>
            {mode === "register" && (
              <label>
                Your name
                <input
                  autoComplete="name"
                  name="name"
                  placeholder="What should we call you?"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  maxLength={60}
                />
              </label>
            )}
            <label>
              Email address
              <input
                type="email"
                autoComplete="email"
                name="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                maxLength={254}
              />
            </label>
            <label>
              Password
              <span className="password-field">
                <input
                  type={showPassword ? "text" : "password"}
                  autoComplete={
                    mode === "register" ? "new-password" : "current-password"
                  }
                  name="password"
                  placeholder={
                    mode === "register"
                      ? "At least 10 characters"
                      : "Your password"
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={mode === "register" ? 10 : 1}
                  maxLength={128}
                />
                <button
                  type="button"
                  className="icon-button"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </span>
            </label>
            <label className="consent-choice">
              <input
                type="checkbox"
                checked={rememberDevice}
                onChange={(e) => setRememberDevice(e.target.checked)}
              />
              <span>
                <strong>Remember this device</strong>
                <small>
                  I allow a secure login cookie for up to one year. I can turn
                  this off in settings.
                </small>
              </span>
            </label>
            <ErrorMessage message={error} />
            <button className="button primary auth-submit" disabled={busy}>
              {busy ? (
                <Spinner />
              ) : (
                <>
                  {mode === "register"
                    ? "Let’s make memories"
                    : "Back to my trips"}
                  <ArrowRight size={18} />
                </>
              )}
            </button>
            <p className="cookie-note">
              <LockKeyhole size={14} />
              <span>
                Only a necessary session cookie without your permission. No
                tracking. No advertising.
              </span>
            </p>
          </form>
        </section>
      </main>
      <footer className="welcome-footer">
        <span>Made for trips worth remembering.</span>
        <span>Yours to share. Yours to keep private.</span>
      </footer>
    </div>
  );
}
