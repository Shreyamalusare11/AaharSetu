import { ArrowLeft, ArrowRight, Building2, Check, Heart, Leaf, LockKeyhole, Mail, Recycle, UserRound, Users } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { auth, message, roles, type PublicRole, type Session } from "./auth";
import { Brand, Feedback, Field, NameField } from "./ui";
import "./auth.css";

function AuthField({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return <div className="auth-input-row"><span className="auth-input-icon" aria-hidden="true">{icon}</span>{children}</div>;
}

const pillars = [
  { icon: Recycle, label: <>Reduce<br/>food waste</> },
  { icon: Users, label: <>Support<br/>communities</> },
  { icon: Heart, label: <>Help local<br/>NGOs</> },
  { icon: Leaf, label: <>Build a<br/>greener planet</> },
];

export default function Access({ register = false, enter, notice }: {
  register?: boolean; enter: (session: Session) => void; notice?: string;
}) {
  const [params] = useSearchParams();
  const [role, setRole] = useState<PublicRole>(() => roles.find(r => r.id === params.get("role"))?.id ?? "DONOR");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    const password = String(fields.get("password"));
    if (new TextEncoder().encode(password).length > 72) return setError("Use a shorter password. The limit is 72 UTF-8 bytes.");
    const organizationName = String(fields.get("organizationName")).trim();
    if (register && organizationName.length < 2) return setError("Enter at least two characters for your organization.");
    setBusy(true);
    setError("");
    try {
      const credentials = { email: fields.get("email"), password };
      const session = await auth<Session>(register ? "register" : "login", register ?
        { ...credentials, role, displayName: fields.get("displayName"), organizationName } : credentials);
      enter(session);
    } catch (err) { setError(message(err)); }
    finally { setBusy(false); }
  }
  return <main className={`access auth-page${register ? " is-register" : ""}`} id="main">
    <section className="auth-story" aria-label="AaharSetu mission">
      <Brand/>
      <div className="auth-story-copy">
        <h2>Rescue Food.<br/>Nourish <em>Lives.</em></h2>
        <p>{register ? "Be a part of the change. Help reduce food waste and fight hunger together." : "Connect with donors, NGOs and communities to reduce food waste and fight hunger together."}</p>
      </div>
      <img className="auth-story-image" src="/rescue.webp" width="1402" height="1050" alt="Community members sharing a crate of fresh produce" fetchPriority="high"/>
      <div className="auth-pillars" aria-label="AaharSetu's mission">
        {pillars.map(({icon: Icon, label}, index) => <div className="auth-pillar" key={index}><Icon size={22} aria-hidden="true"/><span>{label}</span></div>)}
      </div>
    </section>
    <section className="form-wrap auth-card">
      <Link className="back" to="/"><ArrowLeft size={17}/> Back to home</Link>
      <h1>{register ? "Create your account" : "Welcome back"}</h1>
      <p>{register ? <>Already have an account? <Link className="text-link" to="/login">Log in</Link></> : "Log in to continue your journey with AaharSetu."}</p>
      {notice && <p className="notice" role="status">{notice}</p>}
      <form onSubmit={submit} aria-busy={busy}>
        {register && <>
          <fieldset><legend>Choose your role</legend>
            <div className="grid grid-cols-3 gap-2">{roles.map(({id,label,icon: Icon}) =>
              <label className="choice" key={id}>
                <input className="sr-only" type="radio" name="role" value={id} checked={role === id} onChange={() => setRole(id)}/>
                <Icon size={25} aria-hidden="true"/><span>{label}</span>{role === id && <Check className="auth-role-check" size={16} aria-label="Selected"/>}
              </label>)}</div>
          </fieldset>
          <AuthField icon={<UserRound size={20}/>}><NameField placeholder="Enter your full name"/></AuthField>
          <AuthField icon={<Building2 size={20}/>}><Field name="organizationName" label="Organization name" placeholder="Enter your organization name" autoComplete="organization" minLength={2} maxLength={180} required/></AuthField>
        </>}
        <AuthField icon={<Mail size={20}/>}><Field type="email" name="email" label="Email address" placeholder="Enter your email address" autoComplete="email" maxLength={320} required/></AuthField>
        <AuthField icon={<LockKeyhole size={20}/>}><Field type="password" name="password" label="Password" placeholder={register ? "Create a strong password" : "Enter your password"} autoComplete={register ? "new-password" : "current-password"}
          minLength={register ? 12 : 1} maxLength={72} required hint={register ? "At least 12 characters, up to 72 UTF-8 bytes." : undefined}/></AuthField>
        {!register && <Link className="text-link auth-forgot" to="/forgot-password">Forgot password?</Link>}
        <Feedback error={error}/>
        <button className={`btn auth-submit${register ? " is-register" : ""}`} disabled={busy}>{busy ? "Please wait…" : register ? "Create account" : "Log in"} <ArrowRight size={19}/></button>
        <p className="auth-legal">{register ? "Your organization may need verification before some features are available." : <>New to AaharSetu? <Link to="/register">Create an account</Link></>}</p>
      </form>
    </section>
  </main>;
}
