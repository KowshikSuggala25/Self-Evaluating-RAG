import React, { useState } from "react";
import { auth } from "../services/firebase";
import {
  loginWithCredentials,
  signupUser,
  socialLogin,
} from "../services/auth";

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

const AuthModal: React.FC<Props> = ({ isOpen, onClose }) => {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    name: "",
    mobile: "",
    location: "",
    username: "",
    password: "",
    email: "",
  });

  if (!isOpen) return null;

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      if (mode === "login") {
        await loginWithCredentials(formData.username, formData.password);
      } else {
        await signupUser(formData);
      }

      onClose();
    } catch (err: any) {
      setError(
        auth?.currentUser
          ? "Signed in, but profile sync failed. Close this window and sign in again later."
          : err.message,
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSocial = async (provider: "google" | "github" | "apple") => {
    setLoading(true);
    try {
      await socialLogin(provider);

      onClose();
    } catch (err: any) {
      setError(
        auth?.currentUser
          ? "Signed in, but profile sync failed. Close this window and retry later."
          : `Verification via ${provider} failed.`,
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/90 backdrop-blur-xl animate-in fade-in zoom-in-95 duration-300">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-[0_0_50px_rgba(0,0,0,0.5)] w-full max-w-md max-h-[95vh] overflow-y-auto ring-1 ring-slate-700/50">
        <button
          className="float-right p-4"
          onClick={onClose}
          aria-label="Close sign-in"
        >
          ✕
        </button>
        {/* Header */}
        <div className="p-8 pb-4 text-center">
          <div className="w-16 h-16 bg-cyan-500/10 rounded-2xl flex items-center justify-center mx-auto mb-4 border border-cyan-500/20 shadow-[0_0_20px_rgba(34,211,238,0.1)]">
            <svg
              className="w-8 h-8 text-cyan-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 00-2 2zm10-10V7a4 4 0 00-8 0v4h8z"
              />
            </svg>
          </div>
          <h2 className="text-2xl font-bold text-white tracking-tight">
            {mode === "login"
              ? "Researcher Login"
              : "Create Researcher Profile"}
          </h2>
          <p className="text-slate-500 text-xs uppercase font-bold tracking-widest mt-2">
            Secure Database Verification Required
          </p>
        </div>

        {/* Form Container */}
        <div className="px-8 pb-8">
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-lg text-red-400 text-[11px] font-bold flex items-center gap-2 animate-bounce">
                <svg
                  className="w-4 h-4 shrink-0"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
                {error}
              </div>
            )}

            {mode === "signup" && (
              <div className="space-y-3 animate-in slide-in-from-top-2 duration-300">
                <div className="grid grid-cols-2 gap-3">
                  <input
                    required
                    name="name"
                    placeholder="Full Name"
                    value={formData.name}
                    onChange={handleChange}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:border-cyan-500 outline-none transition-all"
                  />
                  <input
                    required
                    name="mobile"
                    placeholder="Mobile #"
                    value={formData.mobile}
                    onChange={handleChange}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:border-cyan-500 outline-none transition-all"
                  />
                </div>
                <input
                  required
                  name="location"
                  placeholder="Primary Location"
                  value={formData.location}
                  onChange={handleChange}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:border-cyan-500 outline-none transition-all"
                />
                <input
                  required
                  type="email"
                  name="email"
                  placeholder="Email Address"
                  value={formData.email}
                  onChange={handleChange}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:border-cyan-500 outline-none transition-all"
                />
              </div>
            )}

            <input
              required
              name="username"
              type={mode === "login" ? "email" : "text"}
              placeholder={mode === "login" ? "Email address" : "Username"}
              value={formData.username}
              onChange={handleChange}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:border-cyan-500 outline-none transition-all"
            />
            <input
              required
              type="password"
              autoComplete={
                mode === "login" ? "current-password" : "new-password"
              }
              name="password"
              placeholder="Password"
              value={formData.password}
              onChange={handleChange}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:border-cyan-500 outline-none transition-all"
            />

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold uppercase rounded-lg shadow-lg shadow-cyan-900/20 transition-all flex items-center justify-center gap-2 group"
            >
              {loading ? (
                <div className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin"></div>
              ) : (
                <>
                  <span>
                    {mode === "login" ? "Authenticate" : "Initialize Profile"}
                  </span>
                  <svg
                    className="w-4 h-4 group-hover:translate-x-1 transition-transform"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M13 7l5 5m0 0l-5 5m5-5H6"
                    />
                  </svg>
                </>
              )}
            </button>
          </form>

          {/* Social Auth Providers */}
          <div className="mt-8">
            <div className="relative mb-6">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-slate-800"></div>
              </div>
              <div className="relative flex justify-center text-[10px] uppercase font-bold text-slate-600">
                <span className="bg-slate-900 px-2 tracking-widest">
                  Enterprise Auth
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {(["google", "apple"] as const).map((provider) => (
                <button
                  key={provider}
                  disabled={loading}
                  onClick={() => handleSocial(provider)}
                  className="py-2.5 bg-slate-950 hover:bg-slate-800 border border-slate-800 rounded-xl flex items-center justify-center transition-all group"
                  title={`Sign in with ${provider}`}
                >
                  <img
                    src={`https://cdn.simpleicons.org/${provider}/E2E8F0`}
                    className="w-5 h-5 opacity-50 group-hover:opacity-100 transition-opacity"
                    alt={provider}
                  />
                </button>
              ))}
            </div>
          </div>

          <div className="mt-8 text-center">
            <button
              disabled={loading}
              onClick={() => {
                setError(null);
                setFormData((prev) => ({
                  ...prev,
                  username: "",
                  password: "",
                }));
                setMode(mode === "login" ? "signup" : "login");
              }}
              className="text-[11px] font-bold text-slate-500 hover:text-cyan-400 uppercase tracking-tighter transition-colors"
            >
              {mode === "login"
                ? "New researcher? Create a profile"
                : "Already registered? Login here"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AuthModal;
