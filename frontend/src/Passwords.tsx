import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, KeyRound } from "lucide-react";
import { auth, AuthError, message } from "./auth";
import { Brand, Feedback, Field } from "./ui";
import "./auth.css";

// A URL fragment never travels to the HTTP server. Remove it before the router starts.
let incoming = "";
if (location.pathname === "/reset-password") {
  incoming = new URLSearchParams(location.hash.slice(1)).get("token") || "";
  history.replaceState(history.state, "", location.pathname);
}

export function PasswordForm({ account, token }: { account?: string; token?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const newPassword = String(fields.get("newPassword"));
    if (!newPassword.trim() || new TextEncoder().encode(newPassword).length > 72)
      return setError("Use a nonblank password of at most 72 UTF-8 bytes.");
    if (newPassword !== fields.get("confirmPassword")) return setError("The new passwords do not match.");
    setError("");
    setBusy(true);
    try {
      if (account)
        await auth(
          "change-password",
          { currentPassword: fields.get("currentPassword"), newPassword },
          account,
        );
      else await auth("reset-password", { token, newPassword });
      window.dispatchEvent(new Event("password-updated"));
    } catch (err) {
      if (err instanceof AuthError && err.status === 401)
        document.dispatchEvent(new Event("session-invalid"));
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} aria-busy={busy}>
      <p>Updating your password signs you out on all devices.</p>
      {account && (
        <Field
          label="Current password"
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          maxLength={72}
          required
        />
      )}
      <Field
        label="New password"
        name="newPassword"
        type="password"
        autoComplete="new-password"
        minLength={12}
        maxLength={72}
        required
        hint="Use at least 12 characters, up to 72 UTF-8 bytes."
      />
      <Field
        label="Confirm new password"
        name="confirmPassword"
        type="password"
        autoComplete="new-password"
        minLength={12}
        maxLength={72}
        required
      />
      <Feedback error={error} />
      <button className="btn" disabled={busy}>
        {busy ? "Updating…" : account ? "Change password" : "Reset password"}
      </button>
      {!account && (
        <Link className="text-link" to="/forgot-password">
          Request a new link
        </Link>
      )}
    </form>
  );
}

function Forgot() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = new FormData(event.currentTarget).get("email");
    setBusy(true);
    setError("");
    try {
      setSent((await auth<{ message: string }>("forgot-password", { email })).message);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }
  return sent ? (
    <div className="notice" role="status">
      <p>{sent} Check your spam folder, too. The link expires in 15 minutes.</p>
      <button type="button" className="text-link mt-4" onClick={() => setSent("")}>
        Try another address
      </button>
    </div>
  ) : (
    <form onSubmit={submit} aria-busy={busy}>
      <p>Enter your account email to request a single-use password reset link.</p>
      <Field name="email" type="email" label="Email address" required autoComplete="email" maxLength={320} />
      <Feedback error={error} />
      <button className="btn" disabled={busy}>
        {busy ? "Requesting…" : "Send reset link"}
      </button>
    </form>
  );
}

export function Recovery({ reset = false }: { reset?: boolean }) {
  const [token] = useState(incoming);
  useEffect(() => {
    incoming = "";
  }, []);
  return (
    <main id="main" className="auth-recovery-page">
      <Brand />
      <div className="form-wrap py-10">
        <Link className="back" to="/login">
          <ArrowLeft size={17} /> Back to login
        </Link>
        <section className="card mt-4">
          <KeyRound aria-hidden="true" />
          <h1 className="text-3xl">{reset ? "Reset password" : "Forgot password?"}</h1>
          {!reset ? (
            <Forgot />
          ) : /^[A-Za-z0-9_-]{43}$/.test(token) ? (
            <PasswordForm token={token} />
          ) : (
            <p>
              Open the complete link in your email or{" "}
              <Link className="text-link" to="/forgot-password">
                request a new link
              </Link>
              .
            </p>
          )}
        </section>
      </div>
    </main>
  );
}
