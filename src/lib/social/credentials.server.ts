// Server-only credentials. Vault is preferred; environment remains the legacy fallback.
export type InstagramCredentials = { token: string; account: string };
type Db = { rpc: (...args: any[]) => any };
export async function instagramCredentials(db?: Db): Promise<InstagramCredentials> {
  if (db) {
    const { data, error } = await db.rpc("social_read_instagram_credentials");
    // A previous deployment may not have the additive Vault migration yet.
    if (error && !["PGRST202", "42883"].includes(error.code))
      throw new Error("Could not read the saved Instagram connection");
    if (!error && data) {
      if (typeof data.token !== "string" || typeof data.account !== "string")
        throw new Error("Saved Instagram connection is incomplete");
      return { token: data.token, account: data.account };
    }
  }
  const token = process.env["INSTAGRAM_ACCESS_TOKEN"]?.trim(),
    account = process.env["INSTAGRAM_ACCOUNT_ID"]?.trim();
  if (!token || !account)
    throw new Error("Instagram is not connected yet (missing access token or account ID).");
  return { token, account };
}
