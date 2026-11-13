/** Only known legacy section addresses are redirected; unknown paths remain 404. */
export function legacySectionPath(pathname: string, query = "") {
  const parts = pathname.replace(/^\/+|\/+$/g, "").split("/");
  const [section, slug] = parts;
  if (section === "panel" && parts.length === 1) return "/admin/monitoring";
  if (!["companies", "people", "rankings", "markets", "partner", "search"].includes(section ?? "")) return null;
  if (parts.length > 2 || (slug && !/^[a-z0-9-]{1,200}$/.test(slug))) return null;
  if ((section === "partner" || section === "search") && slug) return null;
  // Imported ranking claims require validation; the existing rankings hub stays authoritative.
  if (section === "rankings" && slug) return /^\d+$/.test(slug) ? "/en/rankings" : null;
  return `/en/${section}${slug ? `/${slug}` : ""}${section === "search" ? query : ""}`;
}