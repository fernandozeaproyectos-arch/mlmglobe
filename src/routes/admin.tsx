import { createFileRoute, Link, Outlet, useRouter } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "@/integrations/supabase/client";
import { SECTIONS, canAccess, type Profile } from "@/lib/admin-access";
import { ErrorState, Loading } from "@/components/admin/states";

type AdminAuth =
  | { status: "signed_out" }
  | { status: "error"; message: string }
  | { status: "ok"; userId: string; email: string | null; profile: Profile };

export const Route = createFileRoute("/admin")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "MLM Globe back office" },
      { name: "description", content: "MLM Globe internal back office." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  beforeLoad: async (): Promise<{ adminAuth: AdminAuth }> => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return { adminAuth: { status: "signed_out" } };
    // Creates the caller's profile if missing (inactive, no role) and returns it.
    const { data: profile, error: pErr } = await supabase.rpc("ensure_my_profile", {});
    if (pErr || !profile) return { adminAuth: { status: "error", message: pErr?.message ?? "Profile unavailable" } };
    return { adminAuth: { status: "ok", userId: data.user.id, email: data.user.email ?? null, profile: profile as Profile } };
  },
  pendingComponent: () => <Loading label="Checking your session…" />,
  component: AdminLayout,
});

function useSignOut() {
  const qc = useQueryClient();
  const router = useRouter();
  return async () => {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    await router.navigate({ to: "/admin", replace: true });
    router.invalidate();
  };
}

function AdminLayout() {
  const { adminAuth } = Route.useRouteContext();
  const signOut = useSignOut();
  const isAdmin = adminAuth.status !== "signed_out" && adminAuth.status !== "error" && adminAuth.profile?.active && adminAuth.profile?.role === "admin";
  useEffect(() => {
    if (!isAdmin) return;
    const go = () => import("@/lib/social/auto-design").then((m) => m.designPendingPackages()).catch(() => 0);
    go(); const t = setInterval(go, 10 * 60_000);
    return () => clearInterval(t);
  }, [isAdmin]);

  if (adminAuth.status === "signed_out") return <SignIn />;
  if (adminAuth.status === "error")
    return (
      <main className="mx-auto max-w-md p-6">
        <ErrorState error={new Error(adminAuth.message)} />
        <button className="mt-4 underline" onClick={signOut}>Sign out</button>
      </main>
    );

  const { profile, email } = adminAuth;
  if (!profile.active || !profile.role) {
    return (
      <main className="mx-auto max-w-md p-6" aria-labelledby="pending-title">
        <h1 id="pending-title" className="text-2xl font-semibold">Access pending</h1>
        <p className="mt-2 text-muted-foreground">
          You are signed in as {email ?? "this account"}, but an administrator has not yet activated your profile or assigned a role.
        </p>
        <button className="mt-4 rounded border px-3 py-1.5" onClick={signOut}>Sign out</button>
      </main>
    );
  }

  const visible = SECTIONS.filter((s) => canAccess(profile, s.key));
  return (
    <div className="flex min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only">Skip to content</a>
      <nav aria-label="Back office" className="w-56 shrink-0 border-r p-4">
        <p className="mb-1 font-semibold">MLM Globe</p>
        <p className="mb-4 text-xs text-muted-foreground">{email} · {profile.role}</p>
        <ul className="space-y-1">
          <li><Link to="/admin" activeOptions={{ exact: true }} activeProps={{ className: "font-semibold underline" }}>Overview</Link></li>
          {visible.map((s) => (
            <li key={s.key}>
              <Link to={`/admin/${s.key}` as "/admin/articles"} activeProps={{ className: "font-semibold underline" }}>{s.label}</Link>
            </li>
          ))}
        </ul>
        <button className="mt-6 rounded border px-3 py-1.5 text-sm" onClick={signOut}>Sign out</button>
      </nav>
      <main id="main" className="flex-1 p-6">
        <Outlet />
      </main>
    </div>
  );
}

function SignIn() {
  const router = useRouter();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null); setInfo(null);
    if (mode === "in") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setError(error.message);
      else router.invalidate();
    } else {
      const { data, error } = await supabase.auth.signUp({
        email, password, options: { emailRedirectTo: `${window.location.origin}/admin` },
      });
      if (error) setError(error.message);
      else if (!data.session) setInfo("Check your email to confirm your account. An administrator must then activate it.");
      else router.invalidate();
    }
    setBusy(false);
  }

  return (
    <main className="mx-auto max-w-sm p-6">
      <h1 className="mb-4 text-2xl font-semibold">{mode === "in" ? "Sign in" : "Create account"}</h1>
      <form onSubmit={submit} className="space-y-3">
        <div>
          <label htmlFor="email" className="block text-sm">Email</label>
          <input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full rounded border px-2 py-1.5" />
        </div>
        <div>
          <label htmlFor="password" className="block text-sm">Password</label>
          <input id="password" type="password" required minLength={8} autoComplete={mode === "in" ? "current-password" : "new-password"} value={password} onChange={(e) => setPassword(e.target.value)} className="w-full rounded border px-2 py-1.5" />
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {info && <p role="status" className="text-sm">{info}</p>}
        <button type="submit" disabled={busy} className="w-full rounded border bg-primary px-3 py-1.5 text-primary-foreground disabled:opacity-50">
          {busy ? "Please wait…" : mode === "in" ? "Sign in" : "Create account"}
        </button>
      </form>
      <button className="mt-3 text-sm underline" onClick={() => setMode(mode === "in" ? "up" : "in")}>
        {mode === "in" ? "Need an account? Create one" : "Have an account? Sign in"}
      </button>
    </main>
  );
}
