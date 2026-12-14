// Bridge setup state for the page banner and the tools.
//
// Before 1.0 the plugin installed homekit-bridge itself (a detached shell job
// writing ~/.local/lib, ~/.local/bin, a systemd user unit). Programs a
// component plugin runs are confined and end with their call (Peckboard kills
// the process group), granted directories must already exist, and installing
// a service would step outside that confinement, so the install moved to App
// Manager (app "homekit-bridge"), which the page links to. This module only
// probes the bridge and explains what is missing.

import { bridgeConfig, invalidateBridgeToken, DEFAULT_BRIDGE_URL } from "./config";
import { bridgeHealth, hostTransport, BridgeHealth } from "./bridge";
import { versionLt, MIN_HUE_VERSION } from "./hue";

export interface SetupView {
  status: "ok" | "running" | "failed" | "external";
  reason?: string;
  phase?: string;
  error?: string;
  log_tail?: string;
  no_systemd?: boolean;
  no_node?: boolean;
  /// The running bridge is older than the Hue minimum.
  upgrade?: boolean;
}

export interface SetupState {
  bridge: SetupView;
  health: BridgeHealth;
  url: string;
  /// The running bridge is too old for Philips Hue.
  outdated?: { version: string; min: string } | null;
}

export type BridgeNeed = { kind: "missing" | "upgrade"; reason: string; target?: string } | null;

export const APP_MANAGER_HINT = 'Install or update it with App Manager (app "homekit-bridge"), then press Retry.';

// ── pure ──────────────────────────────────────────────────────────────────────────

/// The running bridge predates Philips Hue support (older than
/// MIN_HUE_VERSION), or null. Any URL — the page says so even for a bridge
/// the user runs elsewhere. Pure — tested.
export function outdatedBridge(health: BridgeHealth): { version: string; min: string } | null {
  if (!health.reachable) return null;
  return versionLt(health.version ?? "", MIN_HUE_VERSION) ? { version: health.version ?? "unknown", min: MIN_HUE_VERSION } : null;
}

/// Why homekit-bridge must be installed or updated, or null. Only for the
/// default loopback URL — a bridge the user runs elsewhere is theirs to manage
/// — and never when it refused the token (reinstalling doesn't fix that).
/// Pure — tested.
export function bridgeNeed(health: BridgeHealth, url: string): BridgeNeed {
  if (url.replace(/\/+$/, "") !== DEFAULT_BRIDGE_URL) return null;
  if (health.reachable) {
    const old = outdatedBridge(health);
    return old ? { kind: "upgrade", reason: `homekit-bridge ${old.version} is older than ${old.min} (needed for Philips Hue)`, target: old.min } : null;
  }
  if (health.auth_failed || health.denied) return null;
  return { kind: "missing", reason: "homekit-bridge isn't running" };
}

/// The banner view for a probe result. Pure — tested.
export function setupView(health: BridgeHealth, url: string): SetupView {
  const need = bridgeNeed(health, url);
  if (need?.kind === "upgrade") {
    return { status: "failed", upgrade: true, reason: need.reason, error: `${need.reason}. HomeKit accessories keep working. ${APP_MANAGER_HINT}` };
  }
  if (need?.kind === "missing") {
    return { status: "failed", reason: need.reason, error: `homekit-bridge isn't answering on ${url}. ${APP_MANAGER_HINT}` };
  }
  if (health.reachable) return { status: "ok" };
  // Answering with a rejected token, or a user-run bridge elsewhere.
  return { status: url.replace(/\/+$/, "") === DEFAULT_BRIDGE_URL ? "failed" : "external", error: health.error };
}

// ── entry point ─────────────────────────────────────────────────────────────

/// Probe the bridge. `force` = the page's Retry (re-reads the token file).
export function ensureSetup(force = false): SetupState {
  if (force) invalidateBridgeToken();
  const cfg = bridgeConfig();
  const health = bridgeHealth(hostTransport, cfg);
  return { bridge: setupView(health, cfg.url), health, url: cfg.url, outdated: outdatedBridge(health) };
}

/// For tool calls: a one-line note for the agent when the bridge isn't usable
/// yet, else null. Never throws.
export function setupNote(): string | null {
  try {
    const s = ensureSetup();
    if (s.health.reachable) return null;
    if (s.bridge.status === "failed") return `${s.bridge.error ?? "homekit-bridge isn't reachable"} (the user does this; it is not an agent tool).`;
    return s.health.error ?? null;
  } catch (_e) {
    return null;
  }
}
