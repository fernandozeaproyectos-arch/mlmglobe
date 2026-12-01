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
        const { runNewsCycle } = await import("@/lib/engine/news-cycle.server");
        const input = await request.json().catch(() => null);
        const sourceId = input?.source_id;
        if (sourceId !== undefined && (typeof sourceId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sourceId)))
          return Response.json({ error: "Invalid source ID" }, { status: 400 });
        let result: Awaited<ReturnType<typeof runNewsCycle>>;
        try {
          result = await runNewsCycle(supabaseAdmin as never, sourceId);
        } catch (e) {
          await supabaseAdmin.from("editorial_events").insert({ event_type: "NEWS_CYCLE_FAILED", details: { error: (e as Error).message.slice(0, 300), stage: "news_cycle" } } as never);
          return Response.json({ error: "News cycle failed" }, { status: 500 });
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
        return Response.json({ newsroom_version: "company-catalog-photo-batch-v6", ...result, sec }, { status: "failed" in result && result.failed ? 500 : 200 });
      },
    },
  },
});
