import type { SupabaseClient } from "@supabase/supabase-js";
import { scanDueSources } from "./monitor.server";
import { autoDraftOnce } from "./autodraft.server";

/** One lease covers discovery and publication. Failures in discovery never discard the existing queue. */
export async function runNewsCycle(db: SupabaseClient) {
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
    await stage("monitor", async () => {
      const result = await scanDueSources(db as never);
      stages["monitor"] = result;
      if (result.results.length && result.results.every((source) => source.status === "failed"))
        throw new Error("All attempted news sources failed; continuing the existing publication queue");
      return result;
    });
    const drafts: unknown[] = [];
    for (let i = 0; i < 2 && Date.now() < deadline; i++) {
      // An individual technical error must not prevent the second drafting pass or recovery.
      await stage(`draft_${i}`, async () => {
        const result = await autoDraftOnce(db, { deadline });
        drafts.push(result);
        return result;
      });
      if ((drafts.at(-1) as { skipped?: string } | undefined)?.skipped) break;
    }
    stages["drafting"] = drafts;
    // Repair existing covers even when the optional dedicated media cron has not been activated yet.
    if (Date.now() + 55_000 < deadline) await stage("source_photos", async () =>
      (await import("./source-photo.server")).sourcePhotoBackfill(db, 2, Date.now()+50_000));
    // Independent, bounded recovery stages. Media and Instagram use their own scheduled worker.
    if (Date.now() < deadline) await stage("recovery", async () => {
      const { reevaluateSecondaryDrafts, recentHeldSignals } = await import("./reeval.server");
      return reevaluateSecondaryDrafts(db, await recentHeldSignals(db), "RECOVERY_SEVEN_DAYS_W");
    });
    if (Date.now() < deadline) await stage("languages", async () =>
      (await import("./reeval.server")).retryPendingLanguages(db));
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
