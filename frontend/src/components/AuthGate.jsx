import React, { useState } from "react";
import { KeyRound, LogIn, MailCheck, UserPlus } from "lucide-react";
import apiClient from "../api/client";

export default function AuthGate({ onAuthenticated }) {
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("athlete.dev@omnifitsync.com");
  const [password, setPassword] = useState("OmniFit#2026");
  const [role, setRole] = useState("ATHLETE");
  const [verifyCode, setVerifyCode] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [loading, setLoading] = useState(false);

  const resetFeedback = () => {
    setErrorMsg("");
    setStatusMsg("");
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    resetFeedback();
    setLoading(true);
    try {
      const res = await apiClient.post("/api/v1/auth/login", { email, password });
      localStorage.setItem("omnifit_jwt", res.data.access_token);
      onAuthenticated(res.data.user);
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || "Unable to sign in. Check FastAPI server status.");
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    resetFeedback();
    setLoading(true);
    try {
      const res = await apiClient.post("/api/v1/auth/register", { email, password, role });
      const previewToken = res.data.verification_token_preview;
      setVerifyCode(previewToken || "");
      setStatusMsg(
        `Account registered! 15-minute verification token generated (Dev Preview: ${previewToken}).`
      );
      setMode("verify");
    } catch (err) {
      const detail = err.response?.data?.detail;
      setErrorMsg(typeof detail === "string" ? detail : JSON.stringify(detail));
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async (e) => {
    e.preventDefault();
    resetFeedback();
    setLoading(true);
    try {
      await apiClient.post("/api/v1/auth/verify-email", { email, token: verifyCode });
      setStatusMsg("Email verified (FR2)! You may now sign in.");
      setMode("login");
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || "Verification failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto mt-10 max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl">
      <div className="mb-5 flex gap-2 rounded-lg bg-slate-950 p-1">
        <button
          type="button"
          onClick={() => { resetFeedback(); setMode("login"); }}
          className={`flex-1 rounded-md py-2 text-xs font-semibold transition ${
            mode === "login" ? "bg-emerald-500 text-slate-950" : "text-slate-400 hover:text-white"
          }`}
        >
          Sign In (JWT)
        </button>
        <button
          type="button"
          onClick={() => { resetFeedback(); setMode("register"); }}
          className={`flex-1 rounded-md py-2 text-xs font-semibold transition ${
            mode === "register" ? "bg-emerald-500 text-slate-950" : "text-slate-400 hover:text-white"
          }`}
        >
          Register (FR1)
        </button>
        <button
          type="button"
          onClick={() => { resetFeedback(); setMode("verify"); }}
          className={`flex-1 rounded-md py-2 text-xs font-semibold transition ${
            mode === "verify" ? "bg-emerald-500 text-slate-950" : "text-slate-400 hover:text-white"
          }`}
        >
          Verify 6-Digit (FR2)
        </button>
      </div>

      {statusMsg && (
        <div className="mb-4 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-300">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="mb-4 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
          {errorMsg}
        </div>
      )}

      {mode === "login" && (
        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300">Email Address</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            <LogIn className="h-4 w-4" />
            {loading ? "Authenticating..." : "Sign In to OmniFit Sync"}
          </button>
          <p className="text-center text-[11px] text-slate-400">
            Pre-filled with seeded verified Athlete account (<code>athlete.dev@omnifitsync.com</code>).
          </p>
        </form>
      )}

      {mode === "register" && (
        <form onSubmit={handleRegister} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300">RFC 5322 Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300">
              Password (8+ chars, 1 upper, 1 digit, 1 symbol)
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300">System Role (FR1)</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            >
              <option value="ATHLETE">ATHLETE</option>
              <option value="COACH">COACH</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
          >
            <UserPlus className="h-4 w-4" />
            {loading ? "Creating Account..." : "Create Account"}
          </button>
        </form>
      )}

      {mode === "verify" && (
        <form onSubmit={handleVerify} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300">Account Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300">
              6-Digit Verification Token (15-min expiry)
            </label>
            <div className="relative mt-1">
              <KeyRound className=" left-3 top-2.5 h-4 w-4 text-slate-500 hidden" />
              <input
                type="text"
                maxLength={6}
                required
                value={verifyCode}
                onChange={(e) => setVerifyCode(e.target.value)}
                placeholder="123456"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm tracking-widest text-white"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
          >
            <MailCheck className="h-4 w-4" />
            {loading ? "Verifying..." : "Confirm 6-Digit Token"}
          </button>
        </form>
      )}
    </div>
  );
}
