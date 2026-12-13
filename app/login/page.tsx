"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Lock, Mail } from "lucide-react";
import { Button, ErrorBanner } from "@/components/ui";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const result = await signIn("credentials", {
        email,
        password,
        redirect: false,
      });

      if (result?.error) {
        setError("Invalid email or password");
      } else {
        router.push("/dashboard");
        router.refresh();
      }
    } catch {
      setError("An error occurred. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[linear-gradient(135deg,#014486_0%,#0176d3_55%,#0b827c_100%)] p-4">
      <div className="w-full max-w-[400px] rounded-xl border border-white/20 bg-white p-8 shadow-[0_24px_48px_rgba(0,0,0,0.22)]">
        <div className="mb-7 text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-lg bg-brand text-base font-extrabold tracking-tight text-white shadow-sm">
            CP
          </div>
          <div className="text-xl font-extrabold tracking-tight text-ink">
            COLDPRIME <span className="text-brand">CRM</span>
          </div>
          <div className="mt-1 text-xs text-ink-muted">
            Coldprime Enterprises Corporation
          </div>
          <div className="mt-2 text-[13px] text-ink-muted">
            Sign in to your workspace
          </div>
        </div>

        <form onSubmit={handleSubmit}>
          <ErrorBanner message={error} />

          <div className="mb-4">
            <label className="field-label">Email</label>
            <div className="relative">
              <Mail size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full py-2.5 pl-9 pr-3 text-sm"
                placeholder="name@coldprime.ph"
              />
            </div>
          </div>

          <div className="mb-6">
            <label className="field-label">Password</label>
            <div className="relative">
              <Lock size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
              <input
                type={showPassword ? "text" : "password"}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full py-2.5 pl-9 pr-10 text-sm"
                placeholder="Enter your password"
              />
              <button
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-ink-muted hover:bg-shell hover:text-ink"
              >
                {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>

          <Button
            type="submit"
            variant="primary"
            busy={loading}
            className="w-full py-2.5 text-sm"
          >
            {loading ? "Signing in..." : "Sign In"}
          </Button>
        </form>

        <div className="mt-6 text-center text-[11px] text-ink-muted">
          Coldprime CRM · Cebu &amp; Manila
        </div>
      </div>
    </div>
  );
}
