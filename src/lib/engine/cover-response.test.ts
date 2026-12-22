import { expect, it } from "vitest";
import { coverResponse } from "./cover-response";

it("returns an uncached empty pending response, not a 503 or a fake image, when no photo is available", async () => {
  const response = coverResponse(null);
  expect(response.status).toBe(204);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(response.headers.get("Retry-After")).toBe("60");
  expect(response.headers.get("Content-Type")).toBeNull();
  expect(await response.text()).toBe("");
});

it("serves the actual approved image bytes with the correct media type", async () => {
  const response = coverResponse({ blob: new Blob([new Uint8Array([255, 216, 255])]), type: "image/jpeg" });
  expect(response.status).toBe(200);
  expect(response.headers.get("Content-Type")).toBe("image/jpeg");
  expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([255, 216, 255]);
});