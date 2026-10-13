import { describe, it, expect } from "vitest";
import { contextConflict } from "./photo.server";
import { coverFor, CATEGORY_COVERS } from "./brief";

describe("photo context rule", () => {
  it("rejects an identified hotel in another city", () =>
    expect(contextConflict("File:Lobby of the Roosevelt Hotel, New Orleans 2022.jpg. Hotel lobbies in New Orleans", "hotel lobby interior")).toBe(true));
  it("rejects a different school or university", () => {
    expect(contextConflict("File:Peak to Peak Charter School soccer field and running track, Lafayette, Colorado, USA - 2025.jpg", "athletics running track")).toBe(true);
    expect(contextConflict("Track at University of Oregon", "running track")).toBe(true);
  });
  it("accepts a generic running track without an institution", () =>
    expect(contextConflict("File:Running track lanes close-up.jpg. Running tracks. Athletics", "running track lanes")).toBe(false));
  it("accepts a generic unbranded image", () =>
    expect(contextConflict("File:Hotel lobby interior.jpg. Lobbies. Interiors", "hotel lobby interior")).toBe(false));
  it("falls back to the category cover when no photo is assigned", () =>
    expect(coverFor("leadership")).toBe(CATEGORY_COVERS.leadership));
});
