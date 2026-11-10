// Pure policy: retries do not bypass evidence, freshness or publication rules.
export const DRAFT_RETRY_MS = 60 * 60_000;
export const MAX_DRAFT_ATTEMPTS = 3;
export type AttemptEvent = { event_type: string; occurred_at?: string; details?: unknown };
export function retryAllowed(events: AttemptEvent[], now = Date.now()) {
  const attempts = events.filter((event) => event.event_type === "AUTO_DRAFT_ATTEMPT");
  if (!attempts.length) return true;
  if (
    events.some(
      (event) =>
        event.event_type === "RSS_RULES_HOLD" ||
        (event.event_type === "AUTO_DRAFT_FAILED" &&
          /^RSS_RULES_/.test((event.details as { error?: string } | null)?.error ?? "")),
    )
  )
    return false;
  const times = attempts.map((event) => Date.parse(event.occurred_at ?? ""));
  if (times.some(Number.isNaN)) return false;
  if (times.filter((time) => now - time < 24 * 3600_000).length >= MAX_DRAFT_ATTEMPTS) return false;
  return now - Math.max(...times) >= DRAFT_RETRY_MS;
}
/** Match full-source retrieval's six-hour cooldown; do not burn retries on cached failures. */
export function sourceRetryAllowed(events: AttemptEvent[], now = Date.now()) {
  const attempts = events.filter((event) => event.event_type === "AUTO_SOURCE_ATTEMPT");
  if (!attempts.length) return true;
  const times = attempts.map((event) => Date.parse(event.occurred_at ?? ""));
  return times.every(Number.isFinite) && now - Math.max(...times) >= 6 * 3600_000;
}

export function continuityWarnings(
  lastCycle: string | null,
  lastPublication: string | null,
  now = Date.now(),
) {
  const warnings: string[] = [];
  if (
    !lastCycle ||
    !Number.isFinite(Date.parse(lastCycle)) ||
    now - Date.parse(lastCycle) > 90 * 60_000
  )
    warnings.push("No successful scheduled news cycle in 90 minutes");
  if (
    !lastPublication ||
    !Number.isFinite(Date.parse(lastPublication)) ||
    now - Date.parse(lastPublication) >= 24 * 3600_000
  )
    warnings.push("No English news published in the last 24 hours");
  const local = (time: number) =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Bogota",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(time);
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "America/Bogota",
      hour: "2-digit",
      hourCycle: "h23",
    }).format(now),
  );
  if (
    lastPublication &&
    Number.isFinite(Date.parse(lastPublication)) &&
    now - Date.parse(lastPublication) < 24 * 3600_000 &&
    hour >= 18 &&
    local(Date.parse(lastPublication)) !== local(now)
  ) {
    warnings.push("No English news published today (America/Bogota)");
  }
  return warnings;
}
