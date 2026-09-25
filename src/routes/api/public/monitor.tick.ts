import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export const Route = createFileRoute("/api/public/monitor/tick")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const denied = await authenticateCronRequest(request);
        if (denied) return denied;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { tick } = await import("@/lib/engine/monitor.server");
        try {
          return Response.json(await tick(supabaseAdmin));
        } catch (e) {
          console.error("monitor tick failed", (e as Error).message);
          return Response.json({ error: "tick failed" }, { status: 500 });
        }
      },
    },
  },
});
