import { afterEach, expect, it, vi } from "vitest";
import { instagramCredentials } from "./credentials.server";
import { connectionStatus, updateInstagramCredentials } from "./instagram.server";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it("does not reject a valid configured account whose app-scoped ID differs", async () => {
  vi.stubEnv("INSTAGRAM_ACCESS_TOKEN", "existing-test-token");
  vi.stubEnv("INSTAGRAM_ACCOUNT_ID", "17840000000000000");
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () => new Response(JSON.stringify({ id: "999999999999999", username: "mlmglobe" })),
    ),
  );
  expect(await connectionStatus()).toEqual({ connected: true, username: "mlmglobe", error: null });
});
it("prefers encrypted saved credentials over the legacy environment", async () => {
  vi.stubEnv("INSTAGRAM_ACCESS_TOKEN", "old");
  vi.stubEnv("INSTAGRAM_ACCOUNT_ID", "old-account");
  const db = {
    rpc: vi.fn(async () => ({ data: { token: "saved-token", account: "1784" }, error: null })),
  };
  expect(await instagramCredentials(db)).toEqual({ token: "saved-token", account: "1784" });
});
it("supports deployments before the Vault migration without hiding real database errors", async () => {
  vi.stubEnv("INSTAGRAM_ACCESS_TOKEN", "legacy-token");
  vi.stubEnv("INSTAGRAM_ACCOUNT_ID", "1784");
  expect(
    await instagramCredentials({ rpc: async () => ({ data: null, error: { code: "PGRST202" } }) }),
  ).toEqual({ token: "legacy-token", account: "1784" });
  await expect(
    instagramCredentials({ rpc: async () => ({ data: null, error: { code: "42501" } }) }),
  ).rejects.toThrow("Could not read");
});
it("validates the token's professional account and expected username before saving", async () => {
  const fetch = vi.fn(
    async (_url: unknown, _init?: unknown) =>
      new Response(
        JSON.stringify({ id: "app-scoped", user_id: "17840000000000000", username: "MLMGlobe" }),
      ),
  );
  vi.stubGlobal("fetch", fetch);
  const rpc = vi.fn(async () => ({ error: null }));
  const result = await updateInstagramCredentials({ rpc }, "new-test-token", "@mlmglobe", "admin");
  expect(result).toEqual({ connected: true, username: "MLMGlobe" });
  expect(result).not.toHaveProperty("token");
  expect(rpc).toHaveBeenCalledWith("social_save_instagram_credentials", {
    p_token: "new-test-token",
    p_account: "17840000000000000",
    p_username: "MLMGlobe",
    p_actor: "admin",
  });
  expect(String(fetch.mock.calls[0]?.[0])).toContain("/me?");
  expect(String(fetch.mock.calls[0]?.[0])).not.toContain("new-test-token");
  expect(fetch.mock.calls[0]?.[1]).toMatchObject({
    headers: { Authorization: "Bearer new-test-token" },
  });
  expect(String(fetch.mock.calls[0]?.[0])).not.toContain("/media"); // never publishes during validation
});
it("does not save a revoked/expired token or leak it through an API error", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("expired secret-test-token", { status: 401 })),
  );
  const rpc = vi.fn();
  await expect(
    updateInstagramCredentials({ rpc }, "secret-test-token", "mlmglobe", "admin"),
  ).rejects.toThrow("Instagram rechazó");
  expect(rpc).not.toHaveBeenCalled();
});
it("refuses a token for the wrong account or a response missing the publishing user ID", async () => {
  const rpc = vi.fn();
  for (const response of [
    { user_id: "1784", username: "otheraccount" },
    { id: "app-scoped", username: "mlmglobe" },
  ]) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(response))),
    );
    await expect(
      updateInstagramCredentials({ rpc }, "secret-test-token", "mlmglobe", "admin"),
    ).rejects.toThrow("no corresponde");
  }
  expect(rpc).not.toHaveBeenCalled();
});
it("does not return database errors containing submitted credentials", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ user_id: "1784", username: "mlmglobe" }))),
  );
  const rpc = vi.fn(async () => ({ error: { message: "private submitted-token" } }));
  await expect(
    updateInstagramCredentials({ rpc }, "submitted-token", "mlmglobe", "admin"),
  ).rejects.toThrow("No se pudo guardar");
});
