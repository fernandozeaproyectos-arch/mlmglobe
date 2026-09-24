import type { ReactNode } from "react";

export function Loading({ label = "Loading…" }: { label?: string }) {
  return <p role="status" aria-live="polite" className="p-4 text-muted-foreground">{label}</p>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded border border-dashed p-4 text-muted-foreground">{children}</p>;
}

export function ErrorState({ error }: { error: unknown }) {
  const msg = error instanceof Error ? error.message : typeof error === "object" && error && "message" in error ? String((error as { message: unknown }).message) : "Unknown error";
  return (
    <div role="alert" className="rounded border border-destructive p-4 text-destructive">
      <p className="font-semibold">Something went wrong</p>
      <p className="text-sm">{msg}</p>
    </div>
  );
}

export function NotAuthorized() {
  return (
    <div role="alert" className="rounded border p-6">
      <h2 className="text-lg font-semibold">Not authorized</h2>
      <p className="mt-1 text-muted-foreground">Your role does not have access to this section. No data was requested.</p>
    </div>
  );
}
