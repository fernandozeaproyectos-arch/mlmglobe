import { describe, expect, it } from "vitest";
import { authorityFor, evidencePackage, evidenceReadiness, extractHtml, relatedDocuments, robotsAllows, verificationCoverage, verifyItems, LIMITS, type EvidenceRecord } from "./evidence";
import { canonicalUrl } from "./pipeline";

const PAGE = `<html><head><title>T | FTC</title><link rel="canonical" href="https://www.ftc.gov/news/p1"/>
<meta property="og:site_name" content="Federal Trade Commission"/><meta property="article:published_time" content="2026-09-17T11:14:03-04:00"/><meta property="article:modified_time" content="2026-09-17T13:36:55-04:00"/></head>
<body><nav><a href="/menu">Menu item</a></nav><div class="cookie-banner">We use cookies</div>
<article about="/news/p1" class="teaser"><h1>Header</h1></article>
<article about="/news/p1"><div class="field field--name-body"><p>Acme Corp. will pay $10 million to resolve allegations, the complaint alleges that Acme misled buyers about earnings in 2025 and 2026.</p>
<h2>Order terms</h2><p>“Acme misled people with false earnings claims for years,” said Jane Roe, Director. The proposed order requires Acme to stop.</p>
<ul><li>Sellers will be required to resell 70% of products.</li></ul><p>${"Filler sentence about the case and its background. ".repeat(30)}</p>
<p>See the <a href="/system/files/pdf/Acme-Complaint.pdf">complaint</a>, the <a href="/legal-library/browse/cases-proceedings/acme">case page</a>, <a href="/system/files/pdf/Acme-Order.pdf">order</a>, <a href="/system/files/pdf/Acme-Exhibit.pdf">exhibit</a>, <a href="https://evil.example.com/case/acme.pdf">mirror</a>, <a href="/legal-library/browse">browse</a> and <a href="mailto:x@ftc.gov">mail</a>.</p></div></article>
<footer>Footer text</footer></body></html>`;
const U = "https://www.ftc.gov/news/p1";
const rec = (k: EvidenceRecord["evidence_kind"], text: string | null, status: EvidenceRecord["extraction_status"] = "ok", url = U): EvidenceRecord =>
  ({ evidence_kind: k, authority: authorityFor(k, "regulator"), url, canonical_url: url, title: k, extraction_status: status, body_text: text, content_format: k === "discovery_excerpt" ? "feed" : "html" });

describe("full-source extraction", () => {
  const e = extractHtml(PAGE, "https://ftc.gov/news/p1?utm_source=x");
  it("extracts canonical, title, dates, publisher, body, headings, quotes", () => {
    expect(e.status).toBe("ok"); expect(e.canonical).toBe(U); expect(e.publisher).toBe("Federal Trade Commission");
    expect(e.published).toContain("2026-09-17"); expect(e.modified).toContain("13:36"); expect(e.headings).toEqual(["Order terms"]);
    expect(e.text).toContain("will pay $10 million"); expect(e.quotes[0]).toContain("said Jane Roe");
  });
  it("excludes navigation, cookie banners and footer", () => { expect(e.text).not.toMatch(/Menu item|cookies|Footer text|Header/); });
  it("canonical URL handling strips tracking and www", () => { expect(canonicalUrl("https://www.ftc.gov/news/p1/?utm_source=a#x")).toBe("https://ftc.gov/news/p1"); });
  it("limits related first-party documents: same domain, no index pages, max 3, case page first", () => {
    const d = relatedDocuments(e.links, e.canonical);
    expect(d).toHaveLength(LIMITS.MAX_RELATED);
    expect(d[0]!.url).toContain("cases-proceedings/acme");
    expect(d.every((x) => new URL(x.url).hostname.endsWith("ftc.gov"))).toBe(true);
    expect(d.some((x) => x.url.endsWith("/browse"))).toBe(false);
  });
  it("accepts an explicitly recognised official domain", () => {
    expect(relatedDocuments([{ url: "https://www.atg.wa.gov/case/acme.pdf", text: "complaint" }], U, ["atg.wa.gov"])).toHaveLength(1);
    expect(relatedDocuments([{ url: "https://www.atg.wa.gov/case/acme.pdf", text: "complaint" }], U)).toHaveLength(0);
  });
});

describe("failed extraction handling", () => {
  it("anti-bot page is recorded, not fabricated", () => { const e = extractHtml("<html><body>The request resembles an abusive automated request.</body></html>", U); expect(e.status).toBe("anti_bot"); expect(e.text).toBe(""); });
  it("login wall", () => { expect(extractHtml('<html><body><form><input type="password"></form></body></html>', U).status).toBe("login_required"); });
  it("empty page is a parse failure", () => { expect(extractHtml("<html><body><p>Hi</p></body></html>", U).status).toBe("parse_failed"); });
  it("robots rules", () => {
    const r = "User-agent: *\nDisallow: /private\nAllow: /private/ok\n\nUser-agent: badbot\nDisallow: /";
    expect(robotsAllows(r, "/private/x")).toBe(false); expect(robotsAllows(r, "/private/ok/1")).toBe(true); expect(robotsAllows(r, "/news")).toBe(true);
    expect(robotsAllows("<html>blocked</html>", "/x")).toBe(true);
  });
});

describe("evidence readiness and package", () => {
  const excerpt = rec("discovery_excerpt", "Short feed excerpt about the FTC action against Acme, with a $10 million figure mentioned once.");
  it("sensitive story with only an excerpt: warn and block Generate", () => {
    const r = evidenceReadiness([excerpt], true);
    expect(r.generateAllowed).toBe(false); expect(r.warnings.join(" ")).toMatch(/retrieve the full official source/);
  });
  it("routine story with a limited excerpt allows a brief (no padding)", () => { const r = evidenceReadiness([excerpt], false); expect(r.level).toBe("brief"); expect(r.generateAllowed).toBe(true); });
  it("failed full-source retrieval keeps discovery evidence and says so", () => {
    const r = evidenceReadiness([excerpt, rec("full_source", null, "anti_bot")], true);
    expect(r.fullSourceStatus).toBe("anti_bot"); expect(r.generateAllowed).toBe(false); expect(r.warnings[0]).toMatch(/failed/);
  });
  it("full primary text + official document → deep", () => {
    const full = rec("full_source", extractHtml(PAGE, U).text); const doc = { ...rec("related_document", "The judgment of $10,000,000 is entered. ".repeat(200), "ok", "https://ftc.gov/o.pdf") };
    expect(evidenceReadiness([excerpt, full], true).level).toBe("standard");
    expect(evidenceReadiness([excerpt, full, doc], true).level).toBe("deep");
  });
  it("package is traceable, primary first, excludes excerpt when full evidence exists", () => {
    const p = evidencePackage([excerpt, rec("full_source", "Full text ".repeat(50))]);
    expect(p.text).toMatch(/^\[EVIDENCE 1 \| full_source \| primary/); expect(p.text).not.toContain("Short feed excerpt"); expect(p.used).toEqual([U]);
    expect(evidencePackage([excerpt]).text).toContain("discovery_excerpt");
  });
  it("a long document cannot crowd out a shorter official document", () => {
    const long = rec("related_document", "L".repeat(50_000), "ok", "https://ftc.gov/complaint.pdf"); const short = rec("related_document", "S".repeat(9_000) + "ORDER-END", "ok", "https://ftc.gov/order.pdf");
    const p = evidencePackage([long, rec("full_source", "Full text ".repeat(50)), short], 20_000);
    expect(p.used).toEqual([U, "https://ftc.gov/order.pdf", "https://ftc.gov/complaint.pdf"]); expect(p.text).toContain("ORDER-END"); expect(p.text.length).toBeLessThanOrEqual(20_000);
  });
  it("discovery snippet is never primary", () => { expect(authorityFor("discovery_excerpt", "regulator")).toBe("discovery_only"); expect(authorityFor("full_source", "media")).toBe("secondary"); });
});

describe("verification coverage (read-only)", () => {
  const body = "<p>x</p><h2>To verify before publication</h2><ul><li>What specific conduct and allegations underlie the action?</li><li>Has the proposed order been approved or entered?</li><li>What responses, if any, have Acme issued?</li><li>Removed from body — not found in the source (name: X): y</li></ul>";
  it("reads items without changing the body", () => { const before = body; expect(verifyItems(body)).toHaveLength(4); expect(body).toBe(before); });
  it("classifies against evidence; responses always need the company", () => {
    const c = verificationCoverage(verifyItems(body), [rec("full_source", extractHtml(PAGE, U).text + " The proposed order will have the force of law when approved and signed by the judge.")]);
    expect(c.map((x) => x.status)).toEqual(["evidence_found", "partial", "needs_company_response", "not_a_question"]);
  });
  it("discovery excerpt alone does not count as evidence", () => { expect(verificationCoverage(["Has the proposed order been approved?"], [rec("discovery_excerpt", "proposed order was filed.")])[0]!.status).toBe("not_in_evidence"); });
});
