import React, { useState } from "react";
import {
  GOOGLE_DEMO_ACCOUNTS,
  queueEngine,
  type ApiError,
  type User,
} from "../lib/queueStore";

interface AuthPageProps {
  onSuccess: (user: User) => void;
  onToast: (msg: string, type?: "ok" | "err" | "warn" | "") => void;
}

export function AuthPage({ onSuccess, onToast }: AuthPageProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [googleModalOpen, setGoogleModalOpen] = useState(false);

  const runAuth = async (emailVal: string, pwVal: string, nameVal?: string) => {
    setSubmitting(true);
    setErr("");
    try {
      const user =
        mode === "register" && nameVal
          ? await queueEngine.register(nameVal, emailVal, pwVal)
          : await queueEngine.login(emailVal, pwVal);
      onToast(`Welcome, ${user.name}`, "ok");
      onSuccess(user);
    } catch (e) {
      const apiErr = e as ApiError;
      setErr(apiErr.message || "Authentication failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const n = name.trim();
    const m = email.trim();
    if (mode === "register" && n.length < 2) {
      setErr("Enter your name (2+ characters).");
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(m)) {
      setErr("Enter a valid email address.");
      return;
    }
    if (pw.length < 6) {
      setErr("Password must be at least 6 characters.");
      return;
    }
    void runAuth(m, pw, mode === "register" ? n : undefined);
  };

  const handleDemoLogin = async (demoEmail: string) => {
    setMode("login");
    setSubmitting(true);
    setErr("");
    try {
      const user = await queueEngine.login(demoEmail, "demo123");
      onToast(`Welcome, ${user.name}`, "ok");
      onSuccess(user);
    } catch (e) {
      const apiErr = e as ApiError;
      onToast(apiErr.message || "Login failed", "err");
    } finally {
      setSubmitting(false);
    }
  };

  const handleGooglePick = async (acc: { name: string; email: string }) => {
    setGoogleModalOpen(false);
    setSubmitting(true);
    try {
      const user = await queueEngine.googleLogin(acc);
      onToast(`Signed in with Google as ${user.name}`, "ok");
      onSuccess(user);
    } catch (e) {
      const apiErr = e as ApiError;
      onToast(apiErr.message || "Google sign-in failed", "err");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div className="grid gap-4 grid-cols-1 min-[860px]:grid-cols-[1.6fr_1fr]">
        <div className="qf-card">
          <div className="flex gap-1.5 mb-3">
            <button
              type="button"
              className={`qf-btn sm flex-1 ${
                mode === "login" ? "act" : "ghost text-[#8a98b5]"
              }`}
              onClick={() => {
                setMode("login");
                setErr("");
              }}
            >
              Login
            </button>
            <button
              type="button"
              className={`qf-btn sm flex-1 ${
                mode === "register" ? "act" : "ghost text-[#8a98b5]"
              }`}
              onClick={() => {
                setMode("register");
                setErr("");
              }}
            >
              Register
            </button>
          </div>

          <button
            type="button"
            className="qf-btn ghost w-full py-3 text-base"
            disabled={submitting}
            onClick={() => setGoogleModalOpen(true)}
          >
            <span
              className="w-6 h-6 rounded-full grid place-items-center bg-[#e8eefc] text-[#05070a] font-black text-sm flex-none"
              aria-hidden="true"
            >
              G
            </span>
            <span>Continue with Google</span>
            <span className="text-[0.72rem] px-2 py-0.5 rounded-full border border-[#3b82f6] text-[#9dbfff]">
              demo
            </span>
          </button>

          <div className="flex items-center gap-2.5 my-3.5 text-[#8a98b5] text-xs">
            <span className="flex-1 border-t border-[rgba(70,120,255,0.2)]" />
            <span>or use email</span>
            <span className="flex-1 border-t border-[rgba(70,120,255,0.2)]" />
          </div>

          <form onSubmit={handleSubmit} noValidate>
            {mode === "register" && (
              <div>
                <label htmlFor="an" className="block text-sm text-[#8a98b5]">
                  Name
                </label>
                <input
                  id="an"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full text-[#e8eefc] bg-black/45 border border-[rgba(70,120,255,0.2)] rounded-[10px] px-3 py-2.5 mt-1 mb-2"
                />
              </div>
            )}

            <label htmlFor="ae" className="block text-sm text-[#8a98b5]">
              Email
            </label>
            <input
              id="ae"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full text-[#e8eefc] bg-black/45 border border-[rgba(70,120,255,0.2)] rounded-[10px] px-3 py-2.5 mt-1 mb-2"
            />

            <label htmlFor="ap" className="block text-sm text-[#8a98b5]">
              Password
            </label>
            <input
              id="ap"
              type="password"
              autoComplete="current-password"
              value={pw}
              onChange={(e) => setPw(e.target.value)}
              className="w-full text-[#e8eefc] bg-black/45 border border-[rgba(70,120,255,0.2)] rounded-[10px] px-3 py-2.5 mt-1 mb-2"
            />

            <p className="text-[#ff5d6c] text-sm min-h-[1.1em] m-0 mb-2" role="alert">
              {err}
            </p>
            <button type="submit" className="qf-btn w-full" disabled={submitting}>
              {mode === "register" ? "Create account" : "Login"}
            </button>
          </form>
        </div>

        <div className="qf-card">
          <h3 className="text-xl font-bold mb-2">Quick demo logins</h3>
          <div className="border border-dashed border-[#ffbf47] rounded-xl p-3">
            <b className="text-[#ffbf47] text-xs tracking-[0.1em] block mb-2">
              DEMO ONLY
            </b>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                className="qf-btn ghost sm"
                disabled={submitting}
                onClick={() => void handleDemoLogin("visitor1@demo.edu")}
              >
                Join as test visitor
              </button>
              <button
                type="button"
                className="qf-btn ghost sm"
                disabled={submitting}
                onClick={() => void handleDemoLogin("admissions@demo.edu")}
              >
                Staff: Admissions
              </button>
              <button
                type="button"
                className="qf-btn ghost sm"
                disabled={submitting}
                onClick={() => void handleDemoLogin("accounts@demo.edu")}
              >
                Staff: Accounts
              </button>
            </div>
            <p className="text-[#8a98b5] text-xs mt-2.5 mb-0">
              All demo passwords: <span className="font-num">demo123</span>
            </p>
          </div>
        </div>
      </div>

      {googleModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="gt"
        >
          <div className="bg-[#0b1322] text-[#e8eefc] border border-[rgba(70,120,255,0.2)] rounded-[18px] p-5 max-w-[380px] w-full">
            <h3 id="gt" className="text-lg font-bold m-0 mb-1.5">
              Continue with Google
            </h3>
            <p className="text-[#8a98b5] text-sm mt-0 mb-3">
              Demo mode: pick a sample account. On a live site, this step opens Google&apos;s
              own sign-in window.
            </p>
            <div className="space-y-2">
              {GOOGLE_DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => void handleGooglePick(acc)}
                  className="w-full flex items-center gap-3 text-left px-3 py-2.5 rounded-xl border border-[rgba(70,120,255,0.2)] bg-[#3b82f6]/10 hover:bg-[#3b82f6]/20 hover:border-[#22e08a] transition cursor-pointer"
                >
                  <span
                    className="w-9 h-9 rounded-full grid place-items-center font-extrabold text-[#03140c] bg-gradient-to-br from-[#3b82f6] to-[#22e08a] flex-none"
                    aria-hidden="true"
                  >
                    {acc.name[0]}
                  </span>
                  <span>
                    <b className="block leading-tight">{acc.name}</b>
                    <small className="text-[#8a98b5] block">{acc.email}</small>
                  </span>
                </button>
              ))}
            </div>
            <button
              type="button"
              className="qf-btn ghost w-full mt-3"
              onClick={() => setGoogleModalOpen(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </>
  );
}
