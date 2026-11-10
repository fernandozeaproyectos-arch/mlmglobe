import { describe, expect, it } from "vitest";
import { retryAllowed, sourceRetryAllowed, continuityWarnings } from "./continuity";
const NOW = Date.parse("2026-11-02T18:00:00Z");
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();
const attempt = (minutes: number) => ({
  event_type: "AUTO_DRAFT_ATTEMPT",
  occurred_at: ago(minutes),
});

describe("indefinite newsroom continuity", () => {
  it("starts new stories without a lifetime or daily AI credit quota", () =>
    expect(retryAllowed([], NOW)).toBe(true));
  it("retries a technical failure after an hour rather than dropping a story forever", () => {
    const history = [
      attempt(61),
      { event_type: "AUTO_DRAFT_FAILED", details: { error: "database temporarily unavailable" } },
    ];
    expect(retryAllowed(history, NOW)).toBe(true);
    expect(retryAllowed([attempt(59)], NOW)).toBe(false);
  });
  it("bounds retries to three per rolling day and recovers later while the original freshness gate still applies", () => {
    expect(retryAllowed([attempt(180), attempt(120), attempt(61)], NOW)).toBe(false);
    expect(retryAllowed([attempt(1620), attempt(1560), attempt(1500)], NOW)).toBe(true);
  });
  it("never retries an editorial hold as a technical failure", () => {
    expect(retryAllowed([attempt(61), { event_type: "RSS_RULES_HOLD" }], NOW)).toBe(false);
    expect(
      retryAllowed(
        [
          attempt(61),
          {
            event_type: "AUTO_DRAFT_FAILED",
            details: { error: "RSS_RULES_INSUFFICIENT: missing evidence" },
          },
        ],
        NOW,
      ),
    ).toBe(false);
  });
  it("does not guess when a previous attempt has no trustworthy timestamp", () =>
    expect(retryAllowed([{ event_type: "AUTO_DRAFT_ATTEMPT" }], NOW)).toBe(false));
  it("flags a missing calendar-day publication before midnight, using the owner's timezone", () => {
    const evening = Date.parse("2026-11-02T23:15:00Z"); // 18:15 Bogota
    expect(
      continuityWarnings(new Date(evening).toISOString(), "2026-11-02T00:00:00Z", evening),
    ).toEqual(["No English news published today (America/Bogota)"]);
    expect(
      continuityWarnings(new Date(evening).toISOString(), "2026-11-02T06:00:00Z", evening),
    ).toEqual([]);
  });
  it("distinguishes a stopped scheduler from a working cycle without enough news", () => {
    expect(continuityWarnings(ago(30), ago(60), NOW)).toEqual([]);
    expect(continuityWarnings(ago(91), ago(60), NOW)).toEqual([
      "No successful scheduled news cycle in 90 minutes",
    ]);
    expect(continuityWarnings(ago(30), ago(1440), NOW)).toEqual([
      "No English news published in the last 24 hours",
    ]);
    expect(continuityWarnings(null, null, NOW)).toHaveLength(2);
    expect(continuityWarnings("bad", "bad", NOW)).toHaveLength(2);
  });
});

it("lets later stories progress while a source is cooling down, then retries indefinitely", () => {
  expect(sourceRetryAllowed([], NOW)).toBe(true);
  const sourceAttempt = (minutes: number) => ({ event_type: "AUTO_SOURCE_ATTEMPT", occurred_at: ago(minutes) });
  expect(sourceRetryAllowed([sourceAttempt(359)], NOW)).toBe(false);
  expect(sourceRetryAllowed([sourceAttempt(360)], NOW)).toBe(true);
  expect(sourceRetryAllowed([sourceAttempt(1440), sourceAttempt(1080), sourceAttempt(720)], NOW)).toBe(true);
  expect(sourceRetryAllowed([{ event_type: "AUTO_SOURCE_ATTEMPT" }], NOW)).toBe(false);
});
