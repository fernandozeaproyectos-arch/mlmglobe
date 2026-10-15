// Pure, deterministic "visual anchors" for photo search: only places/terms that literally appear in the headline or source text.
const US = "Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming";
const MX = "Nuevo León|Nuevo Leon|Jalisco|Yucatán|Yucatan|Querétaro|Queretaro|Puebla|Guanajuato|Sonora|Chihuahua|Baja California|Quintana Roo|Coahuila|Sinaloa|Veracruz";
const COUNTRIES = "Mexico|México|United States|Canada|Brazil|Brasil|Colombia|Peru|Perú|Chile|Argentina|Spain|España|Portugal|United Kingdom|Germany|France|Italy|Japan|China|Korea|South Korea|Taiwan|Malaysia|Thailand|Vietnam|Philippines|Indonesia|India|Australia|New Zealand|South Africa|Nigeria|Turkey|Poland|Russia|Ukraine";
const REGION_RE = new RegExp(`\\b(${US}|${MX})\\b`);
const COUNTRY_RE = new RegExp(`\\b(${COUNTRIES})\\b`);
/** Capitalised words that are never a city. */
const NOT_CITY = /^(The|A|An|Q[1-4]|January|February|March|April|May|June|July|August|September|October|November|December|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Its|His|Her|Their|This|That|North America|Latin America|Europe|Asia|Africa)$/;
const SECTOR: [RegExp, string][] = [
  [/\bhotel|hospitality|resort/i, "hospitality"], [/\bnail|manicure/i, "nail care"], [/\bskin ?care|cosmetic|beauty|makeup/i, "cosmetics"],
  [/\bhair ?care|shampoo/i, "hair care"], [/\bathlet|sport/i, "sports"], [/\breal estate|brokerage|realtor/i, "real estate"],
  [/\bnutrition|supplement|wellness/i, "nutrition"], [/\bbusiness development|office|headquarters|center|centre|workplace|workplaces|employee|employees/i, "business"],
];

export type Anchors = { company?: string | undefined; city?: string | undefined; region?: string | undefined; country?: string | undefined; sector?: string | undefined };

/** City/region/country/sector found verbatim in the text; nothing is inferred. */
export function visualAnchors(headline: string, text: string, company?: string): Anchors {
  const all = `${headline}\n${text}`;
  let region = all.match(REGION_RE)?.[1];
  let country = all.match(COUNTRY_RE)?.[1];
  let city: string | undefined;
  const isPlaceWord = (c: string) => !NOT_CITY.test(c) && !REGION_RE.test(c) && !COUNTRY_RE.test(c) && (!company || !company.includes(c));
  // "in Grand Rapids, Michigan" / "in Monterrey, Mexico" / "based in Monterrey" / "Monterrey Business Development Center"
  for (const m of all.matchAll(/\b(?:in|based in|at|en|em)\s+((?:[A-Z][a-zà-ÿ]+\s){0,2}[A-Z][a-zà-ÿ]+),?\s+(?:[A-Z]|\b)/g)) {
    const c = (m[1] ?? "").replace(/(\s(?:Business|Development|Distribution|Experience|Training|Center|Office))+$/, "").trim();
    const next = all.slice((m.index ?? 0) + m[0].length - 1, (m.index ?? 0) + m[0].length + 30);
    if (isPlaceWord(c) && (REGION_RE.test(next) || COUNTRY_RE.test(next))) {
      city = c; region = next.match(REGION_RE)?.[1]; country = next.match(COUNTRY_RE)?.[1] ?? (region && new RegExp(MX).test(region) ? "Mexico" : region ? "United States" : country);
      break;
    }
  }
  if (!city) {
    const m = headline.match(/\b([A-Z][a-zà-ÿ]+(?:\s[A-Z][a-zà-ÿ]+)?)\s+(?:Business|Development|Distribution|Experience|Training)\s+Center/);
    const after = m ? headline.slice((m.index ?? 0) + m[0].length) : "";
    const c = (m?.[1] ?? "").replace(/\s(?:Business|Development|Distribution|Experience|Training)$/, "");
    if (c && isPlaceWord(c) && COUNTRY_RE.test(after)) { city = c; region = undefined; country = after.match(COUNTRY_RE)?.[1]; }
  }
  const sector = SECTOR.find(([re]) => re.test(all))?.[1];
  return { company, city, region, country, sector };
}

const GENERIC: Record<string, string[]> = {
  hospitality: ["hotel reception desk", "hotel meeting room", "luggage hotel lobby"], "nail care": ["manicure nails", "nail polish"],
  cosmetics: ["skincare cream", "cosmetics"], "hair care": ["hair care", "hair brush"], sports: ["running track lanes", "sports equipment"],
  "real estate": ["suburban houses", "house keys"], nutrition: ["healthy meal", "fruit vegetables"], business: ["modern business office interior", "meeting room"],
};

/** Progressive queries: location + sector, location views, then generic sector, then the category queries. Location label per query. */
export function anchorQueries(a: Anchors, family: string[]): { queries: string[]; locations: Record<string, string> } {
  const out: string[] = [], locations: Record<string, string> = {};
  const add = (q: string, loc?: string) => { if (!out.includes(q)) { out.push(q); if (loc) locations[q] = loc; } };
  const place = a.city ? [a.city, a.region ?? (a.country === "México" ? "Mexico" : a.country)].filter(Boolean).join(" ") : undefined;
  const label = a.city ? [a.city, a.region ?? a.country].filter(Boolean).join(", ") : a.region ?? undefined;
  if (place) {
    if (a.sector === "business") add(`${place} business district`, label);
    for (const v of ["skyline", "cityscape", "panorama"]) add(`${place} ${v}`, label);
  }
  if (a.region && !a.city) for (const v of ["skyline", "cityscape"]) add(`${a.region} ${v}`, a.region); // a known city never falls back to other cities of its region
  for (const q of GENERIC[a.sector ?? ""] ?? []) add(q);
  for (const q of family) add(q);
  return { queries: out.slice(0, 8), locations };
}
