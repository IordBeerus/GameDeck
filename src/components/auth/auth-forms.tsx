"use client";
import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { authClient, signUpWithUsername } from "@/lib/auth-client";

function safeNext(raw: string | null) {
  return raw && raw.startsWith("/") && !raw.startsWith("//") ? raw : "/";
}

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        const { error } = await authClient.signIn.email({ email, password, rememberMe: remember });
        setBusy(false);
        if (error) return setError(error.message ?? "Sign in failed. Check your email and password.");
        router.push(next);
        router.refresh();
      }}
      className="space-y-4"
      aria-describedby={error ? "login-error" : undefined}
    >
      <label className="block">
        <span className="gd-label text-gd-link">Sign in with email</span>
        <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="gd-input" />
      </label>
      <label className="block">
        <span className="gd-label">Password</span>
        <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="gd-input" />
      </label>
      <label className="flex items-center gap-2 text-[13px] text-gd-muted">
        <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="accent-[#66c0f4]" /> Remember me
      </label>
      {error && <p id="login-error" role="alert" className="rounded-[2px] bg-[#4a1d12] px-3 py-2 text-[13px] text-[#ffc8b5]">{error}</p>}
      <button disabled={busy} className="gd-btn gd-btn-blue gd-btn-lg w-full">
        {busy && <Loader2 className="h-4 w-4 animate-spin" />} Sign in
      </button>
      <p className="text-center text-[13px] text-gd-muted">
        New to GameDeck? <Link href={`/register${next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}`} className="gd-link">Create a free account</Link>
      </p>
      <p className="text-center text-[12px] text-gd-dim">
        Forgot your password? Password reset by email isn&apos;t configured on this server yet — ask an administrator to help you regain access.
      </p>
    </form>
  );
}

export function RegisterForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [form, setForm] = useState({ email: "", username: "", name: "", password: "", confirm: "" });
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const usernameValid = /^[a-z0-9_]{3,24}$/.test(form.username);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        if (!usernameValid) return setError("Username must be 3–24 characters: lowercase letters, numbers or underscores.");
        if (form.password.length < 8) return setError("Password must be at least 8 characters.");
        if (form.password !== form.confirm) return setError("Passwords don't match.");
        if (!agree) return setError("Please confirm you're at least 13 years old and agree to the community guidelines.");
        setBusy(true);
        const { error } = await signUpWithUsername({ email: form.email, password: form.password, name: form.name || form.username, username: form.username });
        setBusy(false);
        if (error) return setError(error.message ?? "Could not create your account.");
        router.push(next === "/" ? "/library" : next);
        router.refresh();
      }}
      className="space-y-4"
    >
      <label className="block">
        <span className="gd-label">Email address</span>
        <input type="email" autoComplete="email" required value={form.email} onChange={set("email")} className="gd-input" />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="gd-label">Username</span>
          <input
            autoComplete="username"
            required
            value={form.username}
            onChange={(e) => setForm((f) => ({ ...f, username: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "") }))}
            maxLength={24}
            className="gd-input"
            aria-invalid={!!form.username && !usernameValid}
            aria-describedby="username-hint"
          />
          <span id="username-hint" className="mt-1 block text-[11px] text-gd-dim">gamedeck.example/profile/{form.username || "you"}</span>
        </label>
        <label className="block">
          <span className="gd-label">Display name</span>
          <input autoComplete="nickname" value={form.name} onChange={set("name")} maxLength={40} placeholder={form.username} className="gd-input" />
        </label>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="gd-label">Password</span>
          <input type="password" autoComplete="new-password" required minLength={8} value={form.password} onChange={set("password")} className="gd-input" />
        </label>
        <label className="block">
          <span className="gd-label">Confirm password</span>
          <input type="password" autoComplete="new-password" required value={form.confirm} onChange={set("confirm")} className="gd-input" />
        </label>
      </div>
      <label className="flex items-start gap-2 text-[13px] text-gd-muted">
        <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 accent-[#66c0f4]" />
        <span>I am 13 or older and agree to keep reviews and discussions respectful (see <Link href="/about#community" className="gd-link">community guidelines</Link>).</span>
      </label>
      {error && <p role="alert" className="rounded-[2px] bg-[#4a1d12] px-3 py-2 text-[13px] text-[#ffc8b5]">{error}</p>}
      <button disabled={busy} className="gd-btn gd-btn-green gd-btn-lg w-full">
        {busy && <Loader2 className="h-4 w-4 animate-spin" />} Create account
      </button>
      <p className="text-center text-[13px] text-gd-muted">
        Already have an account? <Link href={`/login${next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}`} className="gd-link">Sign in</Link>
      </p>
    </form>
  );
}
