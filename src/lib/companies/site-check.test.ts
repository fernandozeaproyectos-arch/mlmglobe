import { describe, expect, it } from "vitest";
import { checkOfficialSite, isPrivateIp, matchIdentity, registrable } from "./site-check";

const pub = async () => ["93.184.216.34"];
const html = (title: string, extra = "") => new Response(`<html><head><title>${title}</title>${extra}</head><body></body></html>`, { status: 200, headers: { "content-type": "text/html" } });
const redirect = (to: string) => new Response(null, { status: 301, headers: { location: to } });

describe("site checker", () => {
  it("rejects a private/internal URL", async () => {
    expect((await checkOfficialSite("https://127.0.0.1/", ["X"], async () => html("X"), pub)).ok).toBe(false);
    const r = await checkOfficialSite("https://intranet.example.com/", ["X"], async () => html("X"), async () => ["10.0.0.5"]);
    expect(r).toMatchObject({ ok: false, code: "private_address" });
  });
  it("rejects http and odd ports", async () => {
    expect(await checkOfficialSite("http://acme.com/", ["Acme"], async () => html("Acme"), pub)).toMatchObject({ code: "not_https" });
    expect(await checkOfficialSite("https://acme.com:8443/", ["Acme"], async () => html("Acme"), pub)).toMatchObject({ code: "non_standard_port" });
  });
  it("stops after too many redirects", async () => {
    let i = 0;
    const r = await checkOfficialSite("https://acme.com/", ["Acme"], async () => redirect(`https://acme.com/${++i}`), pub);
    expect(r).toMatchObject({ ok: false, code: "too_many_redirects" });
  });
  it("blocks a redirect into a private network", async () => {
    const f = async (u: RequestInfo | URL) => String(u).includes("acme.com/") && !String(u).includes("in.") ? redirect("https://in.acme.com/") : html("Acme");
    const r = await checkOfficialSite("https://acme.com/", ["Acme"], f as typeof fetch, async (h) => h.startsWith("in.") ? ["192.168.1.2"] : ["93.184.216.34"]);
    expect(r).toMatchObject({ ok: false, code: "private_address" });
  });
  it("sends an unrelated external redirect to review", async () => {
    const r = await checkOfficialSite("https://vivri.com/", ["VIVRI"], async () => redirect("https://vivri-landing.vercel.app/"), pub);
    expect(r).toMatchObject({ ok: false, code: "external_redirect", outcome: "C" });
  });
  it("allows www and locale redirects in the same domain", async () => {
    const f = async (u: RequestInfo | URL) => String(u) === "https://acme.com/" ? redirect("https://www.acme.com/es-mx") : html("Acme México | Home");
    expect(await checkOfficialSite("https://acme.com/", ["Acme"], f as typeof fetch, pub)).toMatchObject({ ok: true, finalUrl: "https://www.acme.com/es-mx" });
  });
  it("fails safely on timeout, TLS error and unavailable site", async () => {
    const t = async () => { throw Object.assign(new Error("t"), { name: "TimeoutError" }); };
    expect(await checkOfficialSite("https://acme.com/", ["Acme"], t as typeof fetch, pub)).toMatchObject({ code: "timeout" });
    const tls = async () => { throw new TypeError("certificate has expired"); };
    expect(await checkOfficialSite("https://acme.com/", ["Acme"], tls as typeof fetch, pub)).toMatchObject({ code: "unreachable_or_tls" });
    expect(await checkOfficialSite("https://acme.com/", ["Acme"], async () => new Response("x", { status: 503 }), pub)).toMatchObject({ code: "http_503" });
    expect(await checkOfficialSite("https://acme.com/", ["Acme"], async () => html("x"), async () => [])).toMatchObject({ code: "dns_no_address" });
  });
  it("rejects oversized responses", async () => {
    const big = new Response("a".repeat(3 * 1024 * 1024), { headers: { "content-type": "text/html" } });
    expect(await checkOfficialSite("https://acme.com/", ["Acme"], async () => big, pub)).toMatchObject({ code: "too_large" });
  });
  it("is conservative with names", () => {
    expect(matchIdentity(["Life"], "<title>Better Life Shop</title>", "lifeshop.com").ok).toBe(false);
    expect(matchIdentity(["Life"], "<title>Life</title>", "lifeco.com").ok).toBe(true);
    expect(matchIdentity(["Acme"], "<title>Welcome</title><h1>Acme</h1>", "other.com").ok).toBe(false);
    expect(matchIdentity(["Hy Cite"], "<title>Hy Cite</title>", "hycite.com").ok).toBe(true);
    expect(matchIdentity(["Herbalife"], "<title>Herbalife México | Líder</title>", "herbalife.com").ok).toBe(true);
    expect(matchIdentity(["Herbalife"], "<title>Best Herbalife deals</title>", "dealsite.com").ok).toBe(false);
  });
  it("helpers", () => {
    expect(registrable("www.terramarbrands.com.mx")).toBe("terramarbrands.com.mx");
    expect(registrable("global.atomy.com")).toBe("atomy.com");
    expect(isPrivateIp("172.20.1.1")).toBe(true);
    expect(isPrivateIp("8.8.8.8")).toBe(false);
  });
});
