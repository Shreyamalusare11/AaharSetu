import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { auth, message, roles, type PublicRole, type Session } from "./auth";
import { Brand, Feedback, Field, NameField } from "./ui";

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
  return <main className="access wrap" id="main">
    <div className="access-art">
      <Brand/>
      <img className="art" src="/rescue.webp" width="1000" height="1122" alt=""/>
      <p>Rescue food. Nourish <em>lives.</em></p>
    </div>
    <div className="form-wrap">
      <Link className="back" to="/"><ArrowLeft size={17}/> Back to home</Link>
      <h1>{register ? "Create your account" : "Welcome back"}</h1>
      <p>{register ? "Already have an account? " : "New to AaharSetu? "}<Link className="text-link" to={register ? "/login" : "/register"}>{register ? "Log in" : "Create an account"}</Link></p>
      {notice && <p className="notice" role="status">{notice}</p>}
      <form onSubmit={submit} aria-busy={busy}>
        {register && <>
          <fieldset><legend>Choose your role</legend>
            <div className="grid grid-cols-3 gap-2">{roles.map(({id,label,icon: Icon}) =>
              <label className="choice" key={id}>
                <input className="sr-only" type="radio" name="role" value={id} checked={role === id} onChange={() => setRole(id)}/>
                <Icon size={22}/>{label}{role === id && <Check className="absolute right-1 top-1" size={15}/>}
              </label>)}</div>
          </fieldset>
          <NameField/>
          <Field name="organizationName" label="Organization name" autoComplete="organization" minLength={2} maxLength={180} required/>
        </>}
        <Field type="email" name="email" label="Email address" autoComplete="email" maxLength={320} required/>
        <Field type="password" name="password" label="Password" autoComplete={register ? "new-password" : "current-password"}
          minLength={register ? 12 : 1} maxLength={72} required hint={register ? "At least 12 characters, up to 72 UTF-8 bytes." : undefined}/>
        {!register && <Link className="text-link justify-self-end" to="/forgot-password">Forgot password?</Link>}
        <Feedback error={error}/>
        <button className="btn" disabled={busy}>{busy ? "Please wait…" : register ? "Create account" : "Log in"} <ArrowRight/></button>
      </form>
    </div>
  </main>;
}
