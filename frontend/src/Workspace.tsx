import {PasswordForm} from "./Passwords";
import Dashboard from "./dashboard/Dashboard";
import { useState, type FormEvent } from "react";
import { LayoutDashboard, LogOut, UserRound } from "lucide-react";
import { NavLink } from "react-router-dom";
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

export default function Workspace({ account, user, profile, save, logout }: {
  account: string; user: User; profile: boolean; save: (body: object) => Promise<void>; logout: () => Promise<void>;
}) {
  const [logoutError,setLogoutError]=useState("");
  const [leaving, setLeaving] = useState(false);
  const path = home(user.role);
  return <div className="workspace">
    <header className="site"><div className="wrap bar">
      <Brand/>
      <button className="back" disabled={leaving} onClick={() => { setLeaving(true); void logout().catch(e=>{setLogoutError(e.message);setLeaving(false);}); }}>
        <LogOut size={18}/>{leaving ? "Logging out…" : "Log out"}
      </button>
    </div></header>
    {logoutError && <div className="wrap"><Feedback error={logoutError}/></div>}
    {!profile ? <Dashboard account={account} user={user}/> : <div className="wrap layout">
      <nav aria-label="Workspace">
        <NavLink to={path} end><LayoutDashboard size={19}/>Overview</NavLink>
        <NavLink to="/profile"><UserRound size={19}/>Profile</NavLink>
      </nav>
      <main id="main">
        <Profile user={user} save={save}/>
        <section className="card mt-6"><h2 className="text-left text-2xl mb-2">Change password</h2><PasswordForm account={account}/></section>
      </main>
    </div>}
  </div>;
}
