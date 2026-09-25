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
