/** Reviewed licensed illustrations; never identify these as the actual event, company or product. */
export const NEWS_COVER_LIBRARY = {
  beauty: "3f7b6ec3-1cea-4c88-a92d-7bcce02c9076",
  hair: "71118e2a-d53f-4ddd-887e-f846e463b44d",
  nutrition: "c288fa7b-447a-4523-9821-0c4881e8cf76",
  business: "15e78101-443c-445e-8e34-b4321e901cc3",
  finance: "c8671614-b18c-4921-8db6-3d77b9792e52",
  sports: "d9b00b5e-8dfd-4e67-98f5-46fc9247c70c",
  water: "803d48cf-e4a0-445e-8ad7-5af1c7489deb",
  warehouse: "af759980-88b6-4a39-97bf-8e163d28818b",
} as const;

export function newsCoverFamily(title: string): keyof typeof NEWS_COVER_LIBRARY {
  if (/warehouse|pickline|logistic|almac[eé]n/i.test(title)) return "warehouse";
  if (/espring|water|acqua|água|agua/i.test(title)) return "water";
  if (/satinique|hair|capelli|shampoo/i.test(title)) return "hair";
  if (/meals?|child nutrition/i.test(title)) return "nutrition";
  if (/artistry|skin|beauty|cosmetic|makeup|packaging/i.test(title) && !/earnings|quarter|dividend|financial/i.test(title)) return "beauty";
  if (/pickleball|sport|athlet/i.test(title)) return "sports";
  if (/nutrilite|nutrition|nutri[cç]|meal|wellness|benessere|energy program/i.test(title)) return "nutrition";
  if (/earnings|quarter|dividend|financial|sales|growth|investor|class action|lost money|repurchase|revenue/i.test(title)) return "finance";
  return "business";
}

export function newsLibraryCover(title: string) {
  return NEWS_COVER_LIBRARY[newsCoverFamily(title)];
}

export function usableNewsCover(media: { storage_path?: string | null; processing_status?: string | null; rights_status?: string | null } | null | undefined) {
  return !!media?.storage_path && /\.(?:jpe?g|png|webp)$/i.test(media.storage_path)
    && media.processing_status === "ready"
    && ["owned", "licensed", "official_press_confirmed", "editorial_source"].includes(media.rights_status ?? "");
}