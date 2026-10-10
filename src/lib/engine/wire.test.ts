import { describe, expect, it } from "vitest";
import { verifiedWireRelease, wirePlatform } from "./wire";
const url = "https://www.prnewswire.com/news-releases/x-302.html";
const txt = "PROVO, Utah, Oct. 8, 2026 /PRNewswire/ -- Nu Skin Enterprises, Inc. (NYSE: NUS) today announced a new partnership.";
describe("wire provenance", () => {
  it("recognises genuine wire hosts only", () => { expect(wirePlatform(url)).toBe("PR Newswire"); expect(wirePlatform("https://prnewswire.com.evil.io/a")).toBeNull(); expect(wirePlatform("https://fakeprnewswire.com/a")).toBeNull(); });
  it("classifies a release whose dateline issuer is the matched company", () => { expect(verifiedWireRelease(url, txt, ["Nu Skin", "Nu Skin Enterprises, Inc."], "2026-10-08")).toMatchObject({ classification: "VERIFIED_CORPORATE_RELEASE_VIA_WIRE", distribution_platform: "PR Newswire" }); });
  it("rejects when the issuer is a different firm (e.g. law firm notice)", () => { expect(verifiedWireRelease(url, "NEW YORK, Oct. 8 /PRNewswire/ -- Rosen Law Firm reminds Nu Skin investors", ["Nu Skin"], "2026-10-08")).toBeNull(); });
  it("rejects without a verifiable date or company", () => { expect(verifiedWireRelease(url, txt, ["Nu Skin"], null)).toBeNull(); expect(verifiedWireRelease(url, txt, [], "2026-10-08")).toBeNull(); });
  it("rejects non-wire hosts", () => { expect(verifiedWireRelease("https://example.com/a", txt, ["Nu Skin"], "2026-10-08")).toBeNull(); });
});
