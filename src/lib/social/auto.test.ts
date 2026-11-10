import { describe, it, expect } from "vitest";
import { socialImagePath } from "./instagram.server";
const photo = { id: "photo", rights_status: "licensed", processing_status: "ready" };
describe("Instagram article photograph", () => {
  it("uses the actual photo regardless of aspect ratio", () => {
    expect(socialImagePath({ ...photo, storage_path: "photo.jpg", width: 400, height: 1200 })).toBe("photo.jpg");
  });
  it("uses the original when variants are WebP", () => {
    expect(socialImagePath({ ...photo, storage_path: "photo.webp", original_path: "photo.png" })).toBe("original:photo.png");
  });
  it.each([null, { ...photo, id: "a1b2c3d4-0000-4000-8000-000000000202" }, { ...photo, rights_status: "rights_not_confirmed" }, { ...photo, storage_path: "photo.webp" }])("rejects unavailable photos instead of a generic background", (m) => {
    expect(() => socialImagePath(m)).toThrow();
  });
});
