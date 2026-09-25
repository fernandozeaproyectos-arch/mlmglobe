import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const Payload = z.object({
  source_key: z.string().min(1).max(120),
  items: z.array(z.object({
    title: z.string().min(3).max(500),
    url: z.string().url().max(2000),
    published: z.string().max(60).optional(),
    text: z.string().max(8000).default(""),
  })).min(1).max(50),
});
const MAX_BYTES = 512_000;

/** n8n ingestion. Disabled (404) until N8N_INGEST_SECRET is configured. Creates detections only; it can never create or publish articles. */
export const Route = createFileRoute("/api/public/ingest")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env["N8N_INGEST_SECRET"];
        if (!secret) return new Response("Not found", { status: 404 });
        const token = /^Bearer (\S+)$/.exec(request.headers.get("authorization") ?? "")?.[1] ?? "";
        const { createHash, timingSafeEqual } = await import("node:crypto");
        const d = (v: string) => createHash("sha256").update(v).digest();
        if (!token || !timingSafeEqual(d(token), d(secret))) return Response.json({ error: "Unauthorized" }, { status: 401 });
        if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES) return Response.json({ error: "Payload too large" }, { status: 413 });
        const raw = await request.text();
        if (raw.length > MAX_BYTES) return Response.json({ error: "Payload too large" }, { status: 413 });
        let body: z.infer<typeof Payload>;
        try { body = Payload.parse(JSON.parse(raw)); } catch (e) { return Response.json({ error: "Invalid payload", detail: (e as Error).message.slice(0, 500) }, { status: 400 }); }
        const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
        const { recordDetections, startRun } = await import("@/lib/engine/monitor.server");
        const { data: src } = await db.from("watchlist_items").select("id,status").eq("source_key", body.source_key).maybeSingle();
        if (!src) return Response.json({ error: "Unknown source_key" }, { status: 404 });
        if (src.status !== "active") return Response.json({ error: "Source is not active" }, { status: 409 });
        const runId = await startRun(db, src.id);
        if (!runId) return Response.json({ error: "A run for this source is already in progress" }, { status: 409 });
        const items = body.items.map((i) => ({ title: i.title, url: i.url, text: i.text, ...(i.published ? { published: i.published } : {}) }));
        try {
          return Response.json({ run_id: runId, status: "completed", ...(await recordDetections(db, src.id, runId, items, "n8n")) });
        } catch (e) {
          await db.rpc("engine_record_failure" as never, { p_item: src.id, p_run: runId, p_message: (e as Error).message } as never);
          console.error("ingest failed", (e as Error).message);
          return Response.json({ run_id: runId, status: "failed" }, { status: 422 });
        }
      },
    },
  },
});
