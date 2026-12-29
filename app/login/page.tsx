"use client";

import { useState } from "react";
import Image from "next/image";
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
    <div className="login-shell flex min-h-screen items-center justify-center p-4 sm:p-6">
      <div className="login-card w-full max-w-[420px] overflow-hidden rounded-2xl border border-white/25 bg-white shadow-xl">
        <div className="h-1.5 w-full bg-[linear-gradient(90deg,#1e3a8a_0%,#4f46e5_60%,#059669_100%)]" />
        <div className="p-7 sm:p-8">
          <div className="mb-7 text-center">
            <div className="mx-auto mb-4 flex h-24 w-24 items-center justify-center rounded-2xl border border-line bg-white p-2 shadow-[0_2px_8px_rgba(30,58,138,0.10)]">
              <Image
                src="/brand/coldprime-logo.png"
                alt="Coldprime IAQ logo"
                width={512}
                height={512}
                unoptimized
                priority
                className="h-full w-full object-contain"
              />
            </div>
            <h1 className="m-0 text-[22px] font-extrabold tracking-tight text-ink">
              COLDPRIME <span className="text-[#1e3a8a]">CRM</span>
            </h1>
            <div className="mx-auto mt-1.5 max-w-[320px] text-[10px] font-semibold uppercase leading-relaxed tracking-[0.08em] text-[#4f46e5] sm:text-[11px]">
              Engineered HVAC &amp; Indoor Air Quality Solutions
            </div>
            <p className="mt-3 text-[13px] text-ink-muted">
              Sign in to your Coldprime workspace
            </p>
          </div>

          <form onSubmit={handleSubmit}>
            <ErrorBanner message={error} />

            <div className="mb-4">
              <label htmlFor="login-email" className="field-label">
                Email
              </label>
              <div className="relative">
                <Mail
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
                />
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full py-2.5 pl-9 pr-3 text-sm"
                  placeholder="name@coldprime.ph"
                />
              </div>
            </div>

            <div className="mb-6">
              <label htmlFor="login-password" className="field-label">
                Password
              </label>
              <div className="relative">
                <Lock
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
                />
                <input
                  id="login-password"
                  name="password"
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
                  aria-pressed={showPassword}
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

          <div className="mt-6 border-t border-line pt-4 text-center text-[11px] leading-relaxed text-ink-muted">
            Coldprime Enterprises Corporation
            <br />
            Cebu &amp; Manila branches
          </div>
        </div>
      </div>
    </div>
  );
}
