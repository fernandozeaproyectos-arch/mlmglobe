/** Missing approved media is a pending resource, not a server outage or an image. */
export function coverResponse(cover: { blob: Blob; type: string } | null): Response {
  if (!cover) return new Response(null, {
    status: 204,
    headers: { "Cache-Control": "no-store", "Retry-After": "60" },
  });
  return new Response(cover.blob, { headers: {
    "Content-Type": cover.type,
    "Cache-Control": "public, max-age=3600",
    "X-Content-Type-Options": "nosniff",
  } });
}