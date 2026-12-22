import { Link } from "react-router-dom";
import type { InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";

export function Brand() {
  return <Link className="brand" to="/"><img src="/mark.svg" width="42" height="42" alt="" />AaharSetu</Link>;
}
export function Field({ label, hint, ...input }: InputHTMLAttributes<HTMLInputElement> & { name: string; label: string; hint?: string }) {
  const [visible, setVisible] = useState(false);
  const password = input.type === "password";
  return <div className="field">
    <label htmlFor={input.name}>{label}</label>
    <div className="relative">
      <input {...input} id={input.name} type={visible ? "text" : input.type}
        className={password ? "pr-12" : ""} aria-describedby={hint ? input.name + "-hint" : undefined}/>
      {password && <button type="button" className="reveal" aria-label={(visible ? "Hide " : "Show ") + label.toLowerCase()}
        onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={19}/> : <Eye size={19}/>}</button>}
    </div>
    {hint && <small id={input.name + "-hint"}>{hint}</small>}
  </div>;
}
export function NameField({ name, placeholder }: { name?: string; placeholder?: string }) {
  return <Field label="Full name" name="displayName" defaultValue={name} placeholder={placeholder} autoComplete="name" required pattern=".*\S.*" maxLength={120}/>;
}
export function Feedback({ error }: { error: string }) {
  return error ? <p role="alert" className="error">{error}</p> : null;
}
