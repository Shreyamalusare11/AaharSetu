import Dashboard from "./dashboard/Dashboard";
import { useState, type FormEvent } from "react";
import { ArrowRight, LayoutDashboard, LogOut, UserRound } from "lucide-react";
import { Link, NavLink } from "react-router-dom";
import { home, label, message, type User } from "./auth";
import { Brand, Feedback, Field, NameField } from "./ui";

function Profile({ user, save }: { user: User; save: (body: object) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    setBusy(true);
    setSaved(false);
    setError("");
    try {
      await save({ displayName: fields.get("displayName"), phone: String(fields.get("phone")).trim() || null,
        avatarUrl: fields.get("avatarUrl") || null });
      setSaved(true);
    } catch (err) { setError(message(err)); }
    finally { setBusy(false); }
  }
  return <section className="card">
    <h1>My profile</h1>
    <p>{label(user.role)} · {user.email}</p>
    <form onSubmit={submit} onChange={() => setSaved(false)} aria-busy={busy}>
      <NameField name={user.displayName}/>
      <Field name="phone" type="tel" label="Phone number (optional)" autoComplete="tel" defaultValue={user.phone ?? ""} maxLength={32}/>
      <Field name="avatarUrl" type="url" label="Profile image URL (optional)" hint="Use an HTTPS link." pattern="https://.+" defaultValue={user.avatarUrl ?? ""} maxLength={2048}/>
      <Feedback error={error}/>
      {saved && <p role="status">Profile saved.</p>}
      <button className="btn justify-self-start" disabled={busy}>{busy ? "Saving…" : "Save changes"}</button>
    </form>
  </section>;
}

export default function Workspace({ token, user, profile, save, logout }: {
  token: string; user: User; profile: boolean; save: (body: object) => Promise<void>; logout: () => Promise<void>;
}) {
  const [leaving, setLeaving] = useState(false);
  const path = home(user.role);
  return <div className="workspace">
    <header className="site"><div className="wrap bar">
      <Brand/>
      <button className="back" disabled={leaving} onClick={() => { setLeaving(true); void logout(); }}>
        <LogOut size={18}/>{leaving ? "Logging out…" : "Log out"}
      </button>
    </div></header>
    {!profile && (user.role === "DONOR" || user.role === "NGO") ? <Dashboard token={token} user={user}/> : <div className="wrap layout">
      <nav aria-label="Workspace">
        <NavLink to={path} end><LayoutDashboard size={19}/>Overview</NavLink>
        <NavLink to="/profile"><UserRound size={19}/>Profile</NavLink>
      </nav>
      <main id="main">
        {profile ? <Profile user={user} save={save}/> :
          <section className="card">
            <p className="tag">{label(user.role)} workspace</p>
            <h1>Welcome, {user.displayName}</h1>
            <p>{user.email}</p>
            {user.organization && <div className="notice"><strong>{user.organization.name}</strong>
              <p>Organization status · {user.organization.status.toLowerCase()}</p>
              {user.organization.status === "PENDING" && <p>Your organization is awaiting admin review.</p>}
            </div>}
            <Link className="btn mt-6" to="/profile">Manage profile <ArrowRight/></Link>
          </section>}
      </main>
    </div>}
  </div>;
}
