import { describe, it, expect } from "vitest";
import { bridgeNeed, outdatedBridge, setupView } from "../src/setup";
import { resolveBridgeToken, DEFAULT_BRIDGE_URL } from "../src/config";

describe("bridgeNeed", () => {
  it("asks for an install only when the default loopback bridge doesn't answer", () => {
    expect(bridgeNeed({ reachable: false, token_source: "none" }, DEFAULT_BRIDGE_URL)).toEqual({ kind: "missing", reason: "homekit-bridge isn't running" });
    expect(bridgeNeed({ reachable: false, token_source: "none" }, DEFAULT_BRIDGE_URL + "/")).not.toBeNull();
    expect(bridgeNeed({ reachable: true, version: "0.2.0", token_source: "file" }, DEFAULT_BRIDGE_URL)).toBeNull();
    // Running but refusing the token: reinstalling won't help.
    expect(bridgeNeed({ reachable: false, auth_failed: true, token_source: "setting" }, DEFAULT_BRIDGE_URL)).toBeNull();
    // A bridge the user runs elsewhere is theirs.
    expect(bridgeNeed({ reachable: false, token_source: "setting" }, "http://127.0.0.1:9999")).toBeNull();
  });
});

describe("upgrade need", () => {
  it("flags a default-URL bridge older than 0.2.0; reports any outdated bridge", () => {
    const old = { reachable: true, version: "0.1.0", token_source: "file" as const };
    expect(bridgeNeed(old, DEFAULT_BRIDGE_URL)).toMatchObject({ kind: "upgrade", target: "0.2.0" });
    expect(bridgeNeed({ ...old, version: "0.2.0" }, DEFAULT_BRIDGE_URL)).toBeNull();
    expect(bridgeNeed({ ...old, version: undefined }, DEFAULT_BRIDGE_URL)).toMatchObject({ kind: "upgrade" });
    expect(bridgeNeed(old, "http://127.0.0.1:9999")).toBeNull();
    expect(outdatedBridge(old)).toEqual({ version: "0.1.0", min: "0.2.0" });
    expect(outdatedBridge({ ...old, version: "0.3.1" })).toBeNull();
    expect(outdatedBridge({ reachable: false, token_source: "none" })).toBeNull();
  });
});

describe("setupView", () => {
  it("points at App Manager instead of installing", () => {
    const missing = setupView({ reachable: false, token_source: "none", error: "x" }, DEFAULT_BRIDGE_URL);
    expect(missing.status).toBe("failed");
    expect(missing.error).toMatch(/App Manager/);
    expect(missing.upgrade).toBeUndefined();
    const old = setupView({ reachable: true, version: "0.1.0", token_source: "file" }, DEFAULT_BRIDGE_URL);
    expect(old).toMatchObject({ status: "failed", upgrade: true });
    expect(old.error).toMatch(/App Manager/);
    expect(setupView({ reachable: true, version: "0.2.0", token_source: "file" }, DEFAULT_BRIDGE_URL)).toEqual({ status: "ok" });
    expect(setupView({ reachable: false, token_source: "setting", error: "down" }, "http://127.0.0.1:9999")).toEqual({ status: "external", error: "down" });
    // Rejected token on the default URL: failed, without an install hint.
    const auth = setupView({ reachable: false, auth_failed: true, token_source: "file", error: "rejected" }, DEFAULT_BRIDGE_URL);
    expect(auth).toEqual({ status: "failed", error: "rejected" });
  });
});

describe("resolveBridgeToken", () => {
  it("prefers the setting, then the token file", () => {
    expect(resolveBridgeToken(" tok ", () => "file")).toEqual({ token: "tok", source: "setting" });
    expect(resolveBridgeToken("", () => "file-token\n")).toEqual({ token: "file-token", source: "file" });
    expect(
      resolveBridgeToken("", () => {
        throw new Error("denied: path outside the grant");
      }),
    ).toEqual({ token: "", source: "none" });
  });
});
