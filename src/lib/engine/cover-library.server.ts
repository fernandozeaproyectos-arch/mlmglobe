import { newsLibraryCover, usableNewsCover } from "./cover-library";

/** A library fallback is licensed and visibly illustrative; it does not grant Instagram eligibility. */
export async function licensedNewsCover(db: any, title: string): Promise<string> {
  const id = newsLibraryCover(title);
  const result = await db.from("media_assets").select("id,storage_path,processing_status,rights_status").eq("id", id).maybeSingle();
  if (result.error || !usableNewsCover(result.data)) throw new Error("No ready licensed news cover is available");
  const image = await db.storage.from("media-variants").download(result.data.storage_path);
  if (image.error || !image.data?.size) throw new Error("The licensed news cover file is unavailable");
  return id;
}