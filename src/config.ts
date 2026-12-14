// Plugin settings with their defaults applied (core returns null for unset),
// plus the homekit-bridge token lookup.

import { getSetting, readPath } from "./host";

export const DEFAULT_BRIDGE_URL = "http://127.0.0.1:7782";

/// The token file homekit-bridge's install writes, read through the granted
/// path prefix `~/.config/homekit-bridge` (capability `paths`, read). Before
/// 1.0 the plugin read `${XDG_CONFIG_HOME:-~/.config}/…` with a shell; a
/// custom XDG_CONFIG_HOME now needs the `bridge_token` setting.
export const TOKEN_FILE = "~/.config/homekit-bridge/token";

export type TokenSource = "setting" | "file" | "none";

export interface BridgeConfig {
  url: string;
  token: string;
  token_source: TokenSource;
}

/// A setting as a trimmed string; "" when unset or when the operator's grant
/// does not cover it (an ungranted `bridge_token` reads as unset, so the
/// token file still works).
function str(key: string): string {
  let v: unknown;
  try {
    v = getSetting(key);
  } catch (_e) {
    return "";
  }
  return typeof v === "string" ? v.trim() : "";
}

/// The explicit `bridge_token` setting wins; otherwise the token the
/// homekit-bridge install wrote to disk. Pure (reader injected).
export function resolveBridgeToken(setting: string, readFile: () => string): { token: string; source: TokenSource } {
  const s = setting.trim();
  if (s) return { token: s, source: "setting" };
  let f = "";
  try {
    f = readFile().trim();
  } catch (_e) {
    f = "";
  }
  return f ? { token: f, source: "file" } : { token: "", source: "none" };
}

// Re-read at most this often, so a reinstall's new token is picked up
// without a host call on every device poll. Per instance (each instance of
// the pool keeps its own copy; a stale copy lives at most this long).
const TOKEN_FILE_TTL_MS = 30_000;
let tokenFile: { value: string; at: number } | null = null;

/// Forget the cached token file (the page's Retry).
export function invalidateBridgeToken(): void {
  tokenFile = null;
}

/// The token file's content, or "" when it is absent, unreadable or outside
/// the operator's grant. The token is never logged or returned to the UI.
function readBridgeTokenFile(): string {
  const now = Date.now();
  if (tokenFile && now - tokenFile.at < TOKEN_FILE_TTL_MS) return tokenFile.value;
  let value = "";
  try {
    value = readPath(TOKEN_FILE).slice(0, 4096).trim();
  } catch (_e) {
    value = "";
  }
  tokenFile = { value, at: now };
  return value;
}

export function bridgeConfig(): BridgeConfig {
  const { token, source } = resolveBridgeToken(str("bridge_token"), readBridgeTokenFile);
  return { url: (str("bridge_url") || DEFAULT_BRIDGE_URL).replace(/\/+$/, ""), token, token_source: source };
}
