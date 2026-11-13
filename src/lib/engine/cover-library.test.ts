import { expect, it, vi } from "vitest";
import { NEWS_COVER_LIBRARY, newsLibraryCover, usableNewsCover } from "./cover-library";
import { licensedNewsCover } from "./cover-library.server";

it("gives every news headline a reviewed cover instead of a missing image", () => {
  expect(newsLibraryCover("New industry announcement")).toBe(NEWS_COVER_LIBRARY.business);
  expect(newsLibraryCover("Amway automated Sydney warehouse pickline")).toBe(NEWS_COVER_LIBRARY.warehouse);
  expect(newsLibraryCover("Nu Skin Enterprises Reports Third Quarter Earnings")).toBe(NEWS_COVER_LIBRARY.finance);
  expect(newsLibraryCover("Artistry skincare launch")).toBe(NEWS_COVER_LIBRARY.beauty);
  expect(newsLibraryCover("New eSpring for clean water")).toBe(NEWS_COVER_LIBRARY.water);
  expect(newsLibraryCover("Nu Skin Reaches 900 Million Meals for Child Nutrition")).toBe(NEWS_COVER_LIBRARY.nutrition);
});
it("never treats missing, unprocessed or uncleared media as a usable cover", () => {
  expect(usableNewsCover(null)).toBe(false);
  expect(usableNewsCover({ storage_path: "image.jpg", processing_status: "ready", rights_status: "rights_not_confirmed" })).toBe(false);
  expect(usableNewsCover({ storage_path: "image.jpg", processing_status: "image_processing_pending", rights_status: "licensed" })).toBe(false);
  expect(usableNewsCover({ storage_path: "image.jpg", processing_status: "ready", rights_status: "licensed" })).toBe(true);
});
it("refuses publication with a library image whose stored file is broken", async () => {
  const db = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { storage_path: "image.jpg", processing_status: "ready", rights_status: "licensed" } }) }) }) }), storage: { from: () => ({ download: vi.fn(async () => ({ error: { message: "missing" } })) }) } };
  await expect(licensedNewsCover(db, "New industry announcement")).rejects.toThrow("file is unavailable");
});