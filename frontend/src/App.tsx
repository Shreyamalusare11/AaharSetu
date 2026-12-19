import { useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { auth, AuthError, home, type Session, type User } from "./auth";
import Landing from "./Landing";
import Access from "./Access";
import Workspace from "./Workspace";

function Pages() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [session, setSession] = useState<Session | null>(null);
  const [notice, setNotice] = useState("");
  const token = session?.accessToken;
  const duration = session?.expiresIn;
  const dashboard = session && home(session.user.role);

  useEffect(() => {
    window.scrollTo(0, 0);
    document.title = (pathname === "/" ? "Food rescue network" : pathname.startsWith("/dashboard") ? "Overview" :
      pathname === "/register" ? "Create account" : pathname === "/profile" ? "Profile" : "Log in") + " | AaharSetu";
    const main = document.querySelector("main");
    main?.setAttribute("tabindex", "-1");
    main?.focus({ preventScroll: true });
  }, [pathname]);

  useEffect(() => {
    if (!token || !duration) return;
    const expire = () => {
      setSession(null);
      setNotice("Your session ended. Please log in again.");
    };
    document.addEventListener("session-invalid", expire);
    const timer = window.setTimeout(expire, duration * 1000);
    const controller = new AbortController();
    async function checkSession() {
      if (document.hidden) return;
      try {
        const { user } = await auth<{user: User}>("profile", undefined, token);
        if (!controller.signal.aborted) setSession(previous => previous && { ...previous, user });
      } catch (err) {
        if (!controller.signal.aborted && err instanceof AuthError && [401,403,404].includes(err.status)) expire();
      }
    }
    document.addEventListener("visibilitychange", checkSession);
    const interval = window.setInterval(checkSession, 60000);
    return () => {
      document.removeEventListener("session-invalid", expire);
      controller.abort();
      document.removeEventListener("visibilitychange", checkSession);
      clearTimeout(timer);
      clearInterval(interval);
    };
  }, [token, duration]);

  function enter(next: Session) {
    setSession(next);
    setNotice("");
    navigate(home(next.user.role), { replace: true });
  }
  async function save(body: object) {
    try {
      const { user } = await auth<{user: User}>("profile", body, token);
      setSession(previous => previous && previous.accessToken === token ? { ...previous, user } : previous);
    } catch (err) {
      if (err instanceof AuthError && [401,403,404].includes(err.status)) {
        setSession(null);
        setNotice("Your session ended. Please log in again.");
      }
      throw err;
    }
  }
  async function logout() {
    try { await auth("logout", undefined, token); setNotice("You have logged out."); }
    catch { setNotice("Signed out locally. Server logout could not be confirmed."); }
    setSession(null);
    navigate("/login", { replace: true });
  }
  const protectedPage = !session || !dashboard ? <Navigate replace to="/login"/> :
    pathname === dashboard || pathname === "/profile" ?
      <Workspace token={session.accessToken} user={session.user} save={save} logout={logout} profile={pathname === "/profile"}/> :
      <Navigate replace to={dashboard}/>;
  return <>
    <a href="#main" className="skip">Skip to content</a>
    <Routes>
      <Route path="/" element={<Landing dashboard={dashboard || undefined}/>}/>
      <Route path="/login" element={dashboard ? <Navigate replace to={dashboard}/> : <Access key="login" enter={enter} notice={notice}/>}/>
      <Route path="/register" element={dashboard ? <Navigate replace to={dashboard}/> : <Access key="register" register enter={enter}/>}/>
      <Route path="/dashboard/*" element={protectedPage}/>
      <Route path="/profile" element={protectedPage}/>
      <Route path="*" element={<Navigate replace to="/"/>}/>
    </Routes>
  </>;
}

export default function App() {
  return <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><Pages/></BrowserRouter>;
}
