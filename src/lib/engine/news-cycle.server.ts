import type { SupabaseClient } from "@supabase/supabase-js";
import { scanDueSources } from "./monitor.server";
import { publishPortalQueue } from "./portal-rss.server";

/** One lease covers discovery and publication. Failures in discovery never discard the existing queue. */
export async function runNewsCycle(db: SupabaseClient, onlySource?: string) {
  const holder = crypto.randomUUID();
  const { data: acquired, error: leaseError } = await db.rpc("engine_acquire_lease", { p_holder: holder, p_seconds: 600 });
  if (leaseError) throw new Error(leaseError.message);
  if (!acquired) return { skipped: "another run is in progress" };
  const errors: Record<string, string> = {};
  const stages: Record<string, unknown> = { source_photos: { skipped: "cycle time budget reached" } };
  const deadline = Date.now() + 180_000;
  const stage = async (name: string, run: () => Promise<unknown>) => {
    try { stages[name] = await run(); }
    catch (error) { errors[name] = (error as Error).message.slice(0, 300); }
  };
  try {
    await stage("company_coverage", () => import("./company-feeds.server").then(module => module.discoverCompanyFeeds(db)));
    await stage("monitor", async () => {
      const result = await scanDueSources(db as never, onlySource, Math.min(deadline, Date.now() + 45_000));
      stages["monitor"] = result;
      if (result.results.length && result.results.every((source) => source.status === "failed"))
        throw new Error("All attempted news sources failed; continuing the existing publication queue");
      return result;
    });
    // Repair existing covers even when the optional dedicated media cron has not been activated yet.
    if (Date.now() + 55_000 < deadline) await stage("source_photos", async () =>
      (await import("./source-photo.server")).sourcePhotoBackfill(db, 2, Date.now()+20_000));
    await stage("publishing", () => publishPortalQueue(db, deadline));
    // Independent, bounded recovery stages. Media and Instagram use their own scheduled worker.
    // Old grammar/secondary-source recovery rules are not run by the imported portal engine.
    const { error } = await db.from("editorial_events").insert({
      event_type: Object.keys(errors).length ? "NEWS_CYCLE_FAILED" : "NEWS_CYCLE_COMPLETED",
      details: { ...stages, errors, ai_calls: 0 },
    });
    if (error) throw new Error(`Could not record news cycle: ${error.message}`);
    return { ...stages, errors, failed: Object.keys(errors).length > 0 };
  } finally {
    const { error } = await db.rpc("engine_release_lease", { p_holder: holder });
    if (error) throw new Error(`Could not release news cycle lease: ${error.message}`);
  }
}
