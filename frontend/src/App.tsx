import {Recovery} from "./Passwords";
import { lazy, Suspense, useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { auth, AuthError, home, type Session, type User } from "./auth";
import Landing from "./Landing";
import Access from "./Access";
const Workspace=lazy(()=>import("./Workspace"));

function Pages() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [session, setSession] = useState<Session | null>(null);
  const [notice, setNotice] = useState("");
  const [restoring, setRestoring] = useState(true);
  const account = session?.user.id;
  useEffect(() => {
    let active = true;
    auth<Session | null>("session")
      .then((value) => {
        if (active) setSession(value);
      })
      .catch(() => {
        if (active) setNotice("Please log in to continue.");
      })
      .finally(() => {
        if (active) setRestoring(false);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(()=>{
    const finish=()=>{
      setSession(null);
      setNotice("Password updated. Log in with your new password.");
      navigate("/login",{replace:true});
    };
    window.addEventListener("password-updated",finish);
    return ()=>window.removeEventListener("password-updated",finish);
  },[navigate]);
  const duration = session?.expiresIn;
  const dashboard = session && home(session.user.role);

  useEffect(() => {
    window.scrollTo(0, 0);
    document.title = pathname==="/forgot-password" ? "Forgot password | AaharSetu" : pathname==="/reset-password" ? "Reset password | AaharSetu" :
      (pathname === "/"
        ? "Food rescue network"
        : pathname.startsWith("/dashboard")
          ? "Overview"
          : pathname === "/register"
            ? "Create account"
            : pathname === "/profile"
              ? "Profile"
              : "Log in") + " | AaharSetu";
    const main = document.querySelector("main");
    main?.setAttribute("tabindex", "-1");
    main?.focus({ preventScroll: true });
  }, [pathname, restoring]);

  useEffect(() => {
    if (!account || !duration) return;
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
        const { user } = await auth<{ user: User }>("profile", undefined, account);
        if (!controller.signal.aborted) setSession((previous) => previous && { ...previous, user });
      } catch (err) {
        if (!controller.signal.aborted && err instanceof AuthError && [401, 403, 404].includes(err.status))
          expire();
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
  }, [account, duration]);

  function enter(next: Session) {
    setSession(next);
    setNotice("");
    navigate(home(next.user.role), { replace: true });
  }
  async function save(body: object) {
    try {
      const { user } = await auth<{ user: User }>("profile", body, account);
      setSession((previous) => (previous && previous.user.id === account ? { ...previous, user } : previous));
    } catch (err) {
      if (err instanceof AuthError && [401, 403, 404].includes(err.status)) {
        setSession(null);
        setNotice("Your session ended. Please log in again.");
      }
      throw err;
    }
  }
  async function logout() {
    try {
      await auth("logout", undefined, account);
      setNotice("You have logged out.");
    } catch (err) {
      if (!(err instanceof AuthError && err.status === 401))
        throw new Error("Logout failed. Reconnect and retry before leaving this device.");
    }
    setSession(null);
    navigate("/login", { replace: true });
  }
  if (restoring)
    return (
      <main className="wrap py-12" role="main">
        <p role="status">Checking session...</p>
      </main>
    );
  const protectedPage =
    !session || !dashboard ? (
      <Navigate replace to="/login" />
    ) : pathname === dashboard || pathname === "/profile" ? (
      <Workspace
        account={session.user.id}
        user={session.user}
        save={save}
        logout={logout}
        profile={pathname === "/profile"}
      />
    ) : (
      <Navigate replace to={dashboard} />
    );
  return (
    <>
      <a href="#main" className="skip">
        Skip to content
      </a>
      <Suspense fallback={<p role="status" className="wrap py-12">Loading workspace...</p>}><Routes>
        <Route path="/forgot-password" element={<Recovery/>}/>
        <Route path="/reset-password" element={<Recovery reset/>}/>
        <Route path="/" element={<Landing dashboard={dashboard || undefined} />} />
        <Route
          path="/login"
          element={
            dashboard ? (
              <Navigate replace to={dashboard} />
            ) : (
              <Access key="login" enter={enter} notice={notice} />
            )
          }
        />
        <Route
          path="/register"
          element={
            dashboard ? <Navigate replace to={dashboard} /> : <Access key="register" register enter={enter} />
          }
        />
        <Route path="/dashboard/*" element={protectedPage} />
        <Route path="/profile" element={protectedPage} />
        <Route path="*" element={<Navigate replace to="/" />} />
      </Routes></Suspense>
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Pages />
    </BrowserRouter>
  );
}
