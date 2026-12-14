// The Peckboard host functions this plugin calls, through the component SDK.
// `hostCall` throws `HostError` on a denial (`denied: …`), a failed operation
// or an `{"error": …}` reply. Calls stay inside functions so the pure modules
// load under vitest (tests install fakes with `setHostFunctionsForTesting`).

import { getSetting as sdkGetSetting, hostCall, httpRequest as sdkHttpRequest } from "peckboard-plugin-sdk";

// ── Settings (capability `settings`; `bridge_token` also needs `secrets`) ──

export function getSetting(key: string): any {
  return sdkGetSetting(key);
}

// ── Granted paths (capability `paths`, prefix ~/.config/homekit-bridge) ──

/// Read a text file under a granted prefix (`~` allowed; 1 MiB cap).
export function readPath(path: string): string {
  const r = hostCall("read_path", { path });
  return typeof r?.content === "string" ? r.content : "";
}

// ── Outbound HTTP (capability `http`: the origin in setting `bridge_url`,
//    127.0.0.1:7782, loopback) ──

export interface HostHttpResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
}

export function httpRequest(input: {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  timeout_secs?: number;
}): HostHttpResponse {
  return sdkHttpRequest(input) as HostHttpResponse;
}
