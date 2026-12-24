"use client";

import { useState } from "react";
import { BrandLogo } from "@/components/auth";

/** Members-only sign-in. Q&A links work without signing in. */
export default function SignInPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) { setError("Enter your username or call number, and your password."); return; }
    setBusy(true); setError("");
    const res = await fetch("/api/auth/signin", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    }).catch(() => null);
    if (!res) { setBusy(false); setError("Network error. Check your connection."); return; }
    if (!res.ok) {
      const d = await res.json().catch(() => ({})) as { error?: string };
      setBusy(false); setError(d.error ?? "Could not sign in."); setPassword("");
      return;
    }
    const next = new URLSearchParams(window.location.search).get("next");
    window.location.replace(next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/");
  };

  return <main className="signin">
    <div className="signin-brand"><BrandLogo height={52} /></div>
    <h1>Sign in</h1>
    <p className="lede">For registered SBL members. Use your username or call number, and your password.</p>
    <form onSubmit={submit} className="signin-form" noValidate>
      <label className="field">
        <span>Username or call number</span>
        <input value={username} onChange={e => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} inputMode="text" required autoFocus />
      </label>
      <label className="field">
        <span>Password</span>
        <span className="pw-wrap">
          <input type={show ? "text" : "password"} value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" required />
          <button type="button" className="pw-toggle" onClick={() => setShow(s => !s)} aria-label={show ? "Hide password" : "Show password"}>{show ? "Hide" : "Show"}</button>
        </span>
      </label>
      {error && <p className="status-inline error" role="alert">{error}</p>}
      <button className="btn primary block" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
    </form>
    <p className="signin-foot">New here with an event code? <a href="/join">Join an event</a></p>
    <p className="signin-foot">Forgot your password? Ask an SBL organiser to reset it.</p>
    <p className="signin-foot">Asking a question in a session? Open the session&apos;s Q&amp;A link or QR code; no sign-in needed.</p>
  </main>;
}
