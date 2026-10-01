import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/** Scheduled Instagram run (platform cron secret required). Posts at most one approved package. */
export const Route = createFileRoute("/api/public/social/tick")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const denied = await authenticateCronRequest(request);
        if (denied) return denied;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { socialTick } = await import("@/lib/social/instagram.server");
        return Response.json(await socialTick(supabaseAdmin));
      },
    },
  },
});
