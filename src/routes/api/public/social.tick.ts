import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/** Scheduled Instagram run (platform cron secret required). Posts at most one approved package. */
export const Route = createFileRoute("/api/public/social/tick")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const token = /^Bearer (\S+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
        const { data: okToken } = token ? await supabaseAdmin.rpc("engine_verify_token", { p_token: token }) : { data: false };
        if (!okToken) { const denied = await authenticateCronRequest(request); if (denied) return denied; }
        const { socialTick } = await import("@/lib/social/instagram.server");
        const result = await socialTick(supabaseAdmin);
        return Response.json({ social_version: "recovery-v2", ...result });
      },
    },
  },
});
