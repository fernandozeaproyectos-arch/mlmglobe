import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/** Scheduled company verification (platform cron secret or engine token required). Verify-only; respects the pause switch. */
export const Route = createFileRoute("/api/public/verify/tick")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const token = /^Bearer (\S+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
        const { data: okToken } = token ? await supabaseAdmin.rpc("engine_verify_token", { p_token: token }) : { data: false };
        if (!okToken) { const denied = await authenticateCronRequest(request); if (denied) return denied; }
        const { verificationTick } = await import("@/lib/companies/verify.server");
        const r = await verificationTick(supabaseAdmin, "scheduled");
        return Response.json("counts" in r ? { runId: r.runId, counts: r.counts } : r);
      },
    },
  },
});
