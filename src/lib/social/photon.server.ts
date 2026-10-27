// Loads the image library for the live runtime: the WASM file is imported as a ready-made module
// (?module) and handed to photon explicitly. The auto-instantiating entry crashed every page.
// @ts-expect-error -- bundler-provided WASM module import
import wasmModule from "@cf-wasm/photon/photon.wasm?module";
import * as photon from "@cf-wasm/photon/others";

let ready: Promise<unknown> | null = null;
export async function loadPhoton() {
  if (!ready) ready = photon.initPhoton({ module_or_path: wasmModule } as never);
  await ready;
  return photon;
}
