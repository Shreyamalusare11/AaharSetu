import { PasswordForm } from "./Passwords";
import Dashboard from "./dashboard/Dashboard";
import { useState, type FormEvent } from "react";
import { home, label, message, type User } from "./auth";
import { Feedback, Field, NameField } from "./ui";
import WorkspaceShell from "./workspace/WorkspaceShell";

function Profile({ user, save }: { user: User; save: (body: object) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    setBusy(true); setSaved(false); setError("");
    try {
      await save({ displayName: fields.get("displayName"), phone: String(fields.get("phone")).trim() || null,
        avatarUrl: fields.get("avatarUrl") || null });
      setSaved(true);
    } catch (err) { setError(message(err)); }
    finally { setBusy(false); }
  }
  const initials = user.displayName.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase()).join("");
  const verification = user.organization?.status || "Not applicable";
  return <>
    <section className="workspace-profile-header"><div className="workspace-profile-avatar"><span>{initials}</span>{user.avatarUrl && <img src={user.avatarUrl} alt="" referrerPolicy="no-referrer" onError={event => event.currentTarget.remove()}/>}</div><div><p className="workspace-eyebrow">Account identity</p><h2>{user.displayName}</h2><p>{user.email}</p></div><span className="workspace-role-badge">{label(user.role)}</span></section>
    <nav className="workspace-settings-nav" aria-label="Account settings sections"><a href="#personal-information">Personal information</a><a href="#organization-information">Organization</a><a href="#account-security">Account security</a></nav>
    <section className="card workspace-card" id="personal-information">
      <div className="workspace-section-heading"><div><h2>Personal information</h2><p>Update the details used to identify and contact you.</p></div></div>
      <form onSubmit={submit} onChange={() => setSaved(false)} aria-busy={busy}>
        <div className="workspace-readonly-field"><span>Email address</span><strong>{user.email}</strong><small>Email changes are not supported by this account API.</small></div>
        <NameField name={user.displayName}/>
        <Field name="phone" type="tel" label="Phone number (optional)" autoComplete="tel" defaultValue={user.phone ?? ""} maxLength={32}/>
        <Field name="avatarUrl" type="url" label="Profile image URL (optional)" hint="Use an HTTPS link. Image uploads are not supported." pattern="https://.+" defaultValue={user.avatarUrl ?? ""} maxLength={2048}/>
        <Feedback error={error}/>
        {saved && <p role="status" className="workspace-success-message">Profile saved successfully.</p>}
        <button className="btn" disabled={busy}>{busy ? "Saving…" : "Save personal information"}</button>
      </form>
    </section>
    <section className="card workspace-card" id="organization-information">
      <div className="workspace-section-heading"><div><h2>Organization information</h2><p>Organization records are managed through administrator review.</p></div></div>
      {user.organization ? <dl className="workspace-account-details"><div><dt>Organization</dt><dd>{user.organization.name}</dd></div><div><dt>Account role</dt><dd>{label(user.role)}</dd></div><div><dt>Verification status</dt><dd><span className="workspace-profile-status">{verification.replaceAll("_", " ")}</span></dd></div></dl> : <p>Administrator account · no organization record.</p>}
      <p className="workspace-readonly-note">Organization name and verification records are read-only in this account interface.</p>
    </section>
  </>;
}

export default function Workspace({ account, user, profile, save, logout }: {
  account: string; user: User; profile: boolean; save: (body: object) => Promise<void>; logout: () => Promise<void>;
}) {
  const [logoutError, setLogoutError] = useState("");
  const [unread, setUnread] = useState(0);
  const path = home(user.role);
  return <WorkspaceShell user={user} profile={profile} unread={unread} dashboardPath={path} logout={async () => {
    try { await logout(); setLogoutError(""); }
    catch (error) { setLogoutError(error instanceof Error ? error.message : "Logout failed."); throw error; }
  }}>
    {logoutError && <Feedback error={logoutError}/>}
    {!profile ? <Dashboard account={account} user={user} onUnread={setUnread}/> : <main id="main" className="workspace-content workspace-stack">
      <header className="workspace-page-heading"><p className="workspace-eyebrow">Account settings</p><h1>Profile and security</h1><p>Manage your personal details, organization identity and password security.</p></header>
      <Profile user={user} save={save}/>
      <section className="card workspace-card" id="account-security"><div className="workspace-section-heading"><div><h2>Account security</h2><p>Password changes revoke existing sessions across devices.</p></div></div><PasswordForm account={account}/></section>
    </main>}
  </WorkspaceShell>;
}
