import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export const Route = createFileRoute("/api/public/news-media/tick")({
  server: { handlers: {
    POST: async ({ request }) => {
      const token = /^Bearer (\S+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
      if (!token) return new Response("Unauthorized", { status: 401 });
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: valid } = await supabaseAdmin.rpc("engine_verify_token", { p_token: token });
      if (!valid) { const denied = await authenticateCronRequest(request); if (denied) return denied; }
      try {
        const result = await (await import("@/lib/engine/media-cycle.server")).runMediaCycle(supabaseAdmin as never);
        return Response.json({ media_version: "archive-repair-v5", ...result });
      } catch {
        return Response.json({ error: "News media cycle failed" }, { status: 500 });
      }
    },
  } },
});
