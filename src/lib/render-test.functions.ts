import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";

/**
 * Public, unauthenticated read of public.render_test by slug.
 * Runs only on the server (createServerFn handler), so the row is fetched
 * during SSR and embedded in the initial HTML. Uses the publishable key and
 * relies on the RLS policy that exposes only the 'ssr-check' row.
 */
export const getRenderTestBySlug = createServerFn({ method: "GET" })
  .inputValidator((input) => z.object({ slug: z.string().min(1) }).parse(input))
  .handler(async ({ data }) => {
    const supabase = createClient<Database>(
      process.env["SUPABASE_URL"]!,
      process.env["SUPABASE_PUBLISHABLE_KEY"]!,
      {
        auth: {
          storage: undefined,
          persistSession: false,
          autoRefreshToken: false,
        },
      },
    );

    const { data: row, error } = await supabase
      .from("render_test")
      .select("slug, title, body")
      .eq("slug", data.slug)
      .maybeSingle();

    if (error) throw new Error(error.message);
    return row ?? null;
  });
