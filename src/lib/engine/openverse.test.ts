import { describe, it, expect } from "vitest";
import { openverseLicenseOk } from "./photo.server";
describe("Openverse license check", () => {
  const by = { license: "by", license_url: "https://creativecommons.org/licenses/by/2.0/" };
  it("accepts CC BY when the original page shows the same license", () => expect(openverseLicenseOk(by, '<a href="https://creativecommons.org/licenses/by/2.0/">')).toBe(true));
  it("rejects when the original page shows another license", () => expect(openverseLicenseOk(by, '<a href="https://creativecommons.org/licenses/by-nc/2.0/">')).toBe(false));
  it("rejects BY-SA, NC and ND", () => { for (const l of ["by-sa", "by-nc", "by-nd"]) expect(openverseLicenseOk({ license: l, license_url: `https://creativecommons.org/licenses/${l}/2.0/` }, `creativecommons.org/licenses/${l}/2.0`)).toBe(false); });
  it("accepts CC0 confirmed on the page", () => expect(openverseLicenseOk({ license: "cc0", license_url: "https://creativecommons.org/publicdomain/zero/1.0/" }, "creativecommons.org/publicdomain/zero/1.0")).toBe(true));
});
