import { expect, it, vi } from "vitest";
import { companyCatalog } from "./company-catalog.server";

it("loads all 1,030 companies despite the API response row cap", async () => {
  const rows = Array.from({ length: 1030 }, (_, index) => ({ id: String(index), legal_name: `Company ${index}`, trade_name: null }));
  const range = vi.fn(async (start: number, end: number) => ({ data: rows.slice(start, end+1), error: null }));
  const is = vi.fn(() => ({ order: () => ({ range }) }));
  const db = { from: () => ({ select: () => ({ is }) }) };
  expect(await companyCatalog(db as never)).toHaveLength(1030);
  expect(is).toHaveBeenCalledWith("canonical_company_id", null);
  expect(range.mock.calls).toEqual([[0,499],[500,999],[1000,1499]]);
});
