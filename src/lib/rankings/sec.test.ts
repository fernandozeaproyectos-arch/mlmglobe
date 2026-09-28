import { describe, expect, it, vi } from "vitest";
import { filingUrl, growth, normalizeCik, parseCompanyFacts, type CompanyFacts, type SecFact } from "./sec";

const f = (o: Partial<SecFact>): SecFact => ({ start: "2024-01-01", end: "2024-12-31", val: 1000, accn: "0000000001-25-000001", form: "10-K", filed: "2025-02-20", ...o });
const facts = (concepts: Record<string, Record<string, SecFact[]>>, tax = "us-gaap"): CompanyFacts => ({ facts: { [tax]: Object.fromEntries(Object.entries(concepts).map(([k, u]) => [k, { units: u }])) } });

describe("SEC EDGAR parsing (deterministic)", () => {
  it("17 valid CIK normalizes to 10 digits", () => { expect(normalizeCik("1180262")).toBe("0001180262"); expect(normalizeCik("CIK0001180262")).toBe("0001180262"); });
  it("18 invalid CIK is rejected", () => { expect(normalizeCik("12AB")).toBeNull(); expect(normalizeCik("12345678901")).toBeNull(); });
  it("19 10-K annual revenue is read", () => { const [y] = parseCompanyFacts(facts({ Revenues: { USD: [f({})] } })); expect(y).toMatchObject({ fiscal_year: 2024, revenue_reported: 1000, form_type: "10-K", review_status: "approved" }); });
  it("20 10-K/A amendment is accepted", () => { const [y] = parseCompanyFacts(facts({ Revenues: { USD: [f({ form: "10-K/A" })] } })); expect(y!.form_type).toBe("10-K/A"); });
  it("21 20-F under IFRS in reported currency", () => { const [y] = parseCompanyFacts(facts({ Revenue: { EUR: [f({ form: "20-F", val: 500 })] } }, "ifrs-full")); expect(y).toMatchObject({ currency_reported: "EUR", taxonomy: "ifrs-full", form_type: "20-F" }); });
  it("22 quarterly 10-Q never used as annual", () => {
    expect(parseCompanyFacts(facts({ Revenues: { USD: [f({ form: "10-Q" })] } }))).toHaveLength(0);
    expect(parseCompanyFacts(facts({ Revenues: { USD: [f({ start: "2024-10-01" })] } }))).toHaveLength(0); // 3-month period inside a 10-K
  });
  it("23 duplicate filings of the same value collapse to one year", () => {
    const r = parseCompanyFacts(facts({ Revenues: { USD: [f({}), f({ accn: "0000000001-26-000001", filed: "2026-02-20" })] } }));
    expect(r).toHaveLength(1); expect(r[0]!.superseded).toHaveLength(0);
  });
  it("24 multiple disagreeing concepts → needs_review, never summed", () => {
    const [y] = parseCompanyFacts(facts({ Revenues: { USD: [f({ val: 1000 })] }, RevenueFromContractWithCustomerExcludingAssessedTax: { USD: [f({ val: 900 })] } }));
    expect(y!.review_status).toBe("needs_review"); expect(y!.revenue_reported).not.toBe(1900);
  });
  it("24b agreeing concepts pick the preferred one", () => {
    const [y] = parseCompanyFacts(facts({ Revenues: { USD: [f({})] }, RevenueFromContractWithCustomerExcludingAssessedTax: { USD: [f({})] } }));
    expect(y).toMatchObject({ review_status: "approved", xbrl_concept: "RevenueFromContractWithCustomerExcludingAssessedTax" });
  });
  it("25 non-monetary units ignored; mixed currencies → needs_review", () => {
    expect(parseCompanyFacts(facts({ Revenues: { shares: [f({})] } }))).toHaveLength(0);
    expect(parseCompanyFacts(facts({ Revenues: { USD: [f({})], EUR: [f({ val: 900 })] } }))[0]!.review_reason).toBe("multiple_currencies");
  });
  it("26 fiscal year taken from period end; ambiguous years flagged", () => {
    expect(parseCompanyFacts(facts({ Revenues: { USD: [f({ start: "2023-07-01", end: "2024-06-30" })] } }))[0]!.fiscal_year).toBe(2024);
    const r = parseCompanyFacts(facts({ Revenues: { USD: [f({ start: "2023-01-01", end: "2023-12-31" }), f({ start: "2023-01-01", end: "2023-12-30", val: 5 }), f({ start: "2023-07-01", end: "2024-06-30" }), f({ start: "2024-01-01", end: "2024-12-31", val: 7 })] } }));
    expect(r.filter((y) => y.fiscal_year === 2024).every((y) => y.review_status === "needs_review")).toBe(true);
  });
  it("27 later amended value is current; earlier kept as history", () => {
    const [y] = parseCompanyFacts(facts({ Revenues: { USD: [f({ val: 1000 }), f({ val: 1010, form: "10-K/A", accn: "0000000001-25-000009", filed: "2025-05-01" })] } }));
    expect(y).toMatchObject({ revenue_reported: 1010, accession_number: "0000000001-25-000009" }); expect(y!.superseded[0]!.revenue_reported).toBe(1000);
  });
  it("28 growth only between consecutive comparable years", () => {
    expect(growth({ fiscal_year: 2025, revenue: 1120, currency: "USD" }, { fiscal_year: 2024, revenue: 1000, currency: "USD" })).toEqual({ status: "comparable", pct: 12 });
    expect(growth({ fiscal_year: 2025, revenue: 1120, currency: "USD" }, { fiscal_year: 2023, revenue: 1000, currency: "USD" }).status).toBe("unavailable");
    expect(growth({ fiscal_year: 2025, revenue: 1120, currency: "USD" }, { fiscal_year: 2024, revenue: 1000, currency: "EUR" }).status).toBe("non_comparable");
  });
  it("29 SEC API error is reported, not swallowed", async () => {
    process.env["SEC_CONTACT_EMAIL"] = "test@example.invalid";
    const { secFetch } = await import("./sec.server");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("x", { status: 403 })));
    await expect(secFetch("https://data.sec.gov/x", "UA")).rejects.toThrow("sec_http_403");
    vi.unstubAllGlobals();
  });
  it("30 rate limiting: requests are spaced and 429 retried with backoff", async () => {
    const { secFetch } = await import("./sec.server");
    const times: number[] = []; let n = 0;
    vi.stubGlobal("fetch", vi.fn(async () => { times.push(Date.now()); return ++n === 1 ? new Response("", { status: 429 }) : Response.json({ ok: 1 }); }));
    await expect(secFetch("https://data.sec.gov/x", "UA")).resolves.toEqual({ ok: 1 });
    expect(times[1]! - times[0]!).toBeGreaterThanOrEqual(1000);
    vi.unstubAllGlobals();
  }, 10000);
  it("31/32 SEC rows are quality A with accession traceability", () => {
    const [y] = parseCompanyFacts(facts({ Revenues: { USD: [f({})] } }));
    expect(y!.accession_number).toMatch(/^\d{10}-\d{2}-\d{6}$/);
    expect(filingUrl("0001180262", y!.accession_number)).toBe("https://www.sec.gov/Archives/edgar/data/1180262/000000000125000001/");
  });
});
