import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/** Scheduled monitoring tick. Accepts the database-held schedule token or the platform cron secret. */
export const Route = createFileRoute("/api/public/monitor/tick")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = /^Bearer (\S+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
        if (!token) return new Response("Unauthorized", { status: 401 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: okVault } = await supabaseAdmin.rpc("engine_verify_token" as never, { p_token: token } as never);
        if (!okVault) {
          const denied = await authenticateCronRequest(request);
          if (denied) return denied;
        }
        const { tick } = await import("@/lib/engine/monitor.server");
        let result: Awaited<ReturnType<typeof tick>>;
        try {
          result = await tick(supabaseAdmin);
        } catch (e) {
          await supabaseAdmin.from("editorial_events").insert({ event_type: "NEWS_CYCLE_FAILED", details: { error: (e as Error).message.slice(0, 300), stage: "monitor" } } as never);
          console.error("monitor tick failed", (e as Error).message);
          return Response.json({ error: "tick failed" }, { status: 500 });
        }
        // Automatic routine drafting: only after a completed check cycle, single-flight via the engine lease.
        let autoDraft: unknown = { skipped: "check cycle did not run" };
        if (!("skipped" in result)) {
          const holder = crypto.randomUUID();
          const { data: ok } = await supabaseAdmin.rpc("engine_acquire_lease" as never, { p_holder: holder, p_seconds: 600 } as never);
          if (!ok) autoDraft = { skipped: "another run is in progress" };
          else {
            try {
              const { autoDraftOnce } = await import("@/lib/engine/autodraft.server");
              const runs: unknown[] = [];
              for (let i = 0; i < 2; i++) { const r = await autoDraftOnce(supabaseAdmin as never); runs.push(r); if ((r as { skipped?: string }).skipped && !(r as { signal?: string }).signal) break; }
              autoDraft = runs;
              const { reevaluateSecondaryDrafts, REEVAL_FINAL, REEVAL_DSN_LOWRISK, recentHeldSignals, retryPendingLanguages } = await import("@/lib/engine/reeval.server");
              runs.push(await reevaluateSecondaryDrafts(supabaseAdmin as never).catch((e) => ({ reeval_error: (e as Error).message.slice(0, 200) })));
              runs.push(await reevaluateSecondaryDrafts(supabaseAdmin as never, await recentHeldSignals(supabaseAdmin as never), "RECOVERY_SEVEN_DAYS_W").catch((e) => ({ reeval_error: (e as Error).message.slice(0, 200) })));
              runs.push(await reevaluateSecondaryDrafts(supabaseAdmin as never, REEVAL_DSN_LOWRISK, "DSN_LOWRISK_REEVAL_A").catch((e) => ({ reeval_error: (e as Error).message.slice(0, 200) })));
              runs.push(await (await import("@/lib/engine/photo.server")).photoBackfill(supabaseAdmin as never).catch((e) => ({ photo_error: (e as Error).message.slice(0, 200) })));
              runs.push(await retryPendingLanguages(supabaseAdmin as never).catch((e) => ({ lang_retry_error: (e as Error).message.slice(0, 200) })));
              // Prepare Instagram designs on the server after publication; no admin browser required.
              runs.push(await (await import("@/lib/social/instagram.server")).autoPrepare(supabaseAdmin as never).catch((e) => ({ social_prep_error: (e as Error).message.slice(0, 200) })));
              runs.push(await reevaluateSecondaryDrafts(supabaseAdmin as never, REEVAL_FINAL, "SECONDARY_POLICY_REEVAL_FINAL").catch((e) => ({ reeval_error: (e as Error).message.slice(0, 200) })));
            } catch (e) {
              autoDraft = { error: (e as Error).message.slice(0, 200) };
            } finally {
              await supabaseAdmin.rpc("engine_release_lease" as never, { p_holder: holder } as never);
            }
          }
        }
        // SEC EDGAR revenue sync: at most once a day per company (cached), only companies with a confirmed CIK.
        let sec: unknown = { skipped: "not the daily slot" };
        if (new Date().getUTCHours() === 6) {
          try {
            const { syncDue } = await import("@/lib/rankings/sec.server");
            sec = await syncDue(supabaseAdmin as never);
          } catch (e) {
            sec = { error: (e as Error).message.slice(0, 200) };
          }
        }
        const failed = !!(autoDraft as { error?: string })?.error;
        const skipped = !!(autoDraft as { skipped?: string })?.skipped || "skipped" in result;
        const heartbeat = await supabaseAdmin.from("editorial_events").insert({
          event_type: failed ? "NEWS_CYCLE_FAILED" : skipped ? "NEWS_CYCLE_SKIPPED" : "NEWS_CYCLE_COMPLETED",
          details: { monitor: result, drafting: autoDraft, ai_calls: 0 },
        } as never);
        if (heartbeat.error) return Response.json({ error: "Could not record news cycle" }, { status: 500 });
        return Response.json({ ...result, autoDraft, sec }, { status: failed ? 500 : 200 });
      },
    },
  },
});
