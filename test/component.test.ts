// The real component entry (`handle`) against fake Peckboard host functions:
// settings, the granted token file, brokered HTTP, and a narrower grant.
import { describe, it, expect, beforeEach } from "vitest";
import { setHostFunctionsForTesting } from "peckboard-plugin-sdk";
import { handle } from "../src/index";
import { invalidateBridgeToken, TOKEN_FILE } from "../src/config";
import { lamp } from "./fixtures";

type Req = { url: string; method?: string; headers?: Record<string, string>; body?: string };

let settings: Record<string, unknown>;
let deniedSettings: Set<string>;
let tokenFile: string | null;
let httpDenied: boolean;
let bridgeDown: boolean;
let calls: { http: Req[]; readPath: string[] };

function install() {
  setHostFunctionsForTesting({
    get_plugin_setting: (input) => {
      const { key } = JSON.parse(input);
      if (deniedSettings.has(key)) throw `denied: secret setting '${key}' is not granted`;
      return JSON.stringify({ value: settings[key] ?? null });
    },
    read_path: (input) => {
      const { path } = JSON.parse(input);
      calls.readPath.push(path);
      if (tokenFile === null) throw "No such file or directory (os error 2)";
      return JSON.stringify({ path: "/home/u/.config/homekit-bridge/token", content: tokenFile, size: tokenFile.length, truncated: false });
    },
    http_request: (input) => {
      const req: Req = JSON.parse(input);
      calls.http.push(req);
      if (httpDenied) throw `denied: address 127.0.0.1 is loopback and loopback is not granted`;
      if (bridgeDown) throw `error sending request for url (${req.url}): connection refused`;
      const path = req.url.replace(/^https?:\/\/[^/]+/, "").split("?")[0];
      const auth = req.headers?.Authorization;
      if (auth !== "Bearer good") return JSON.stringify({ status: 401, headers: {}, body: JSON.stringify({ error: "unauthorized", code: "unauthorized" }) });
      if (path === "/health") return JSON.stringify({ status: 200, headers: {}, body: JSON.stringify({ ok: true, version: "0.2.0", paired: 1 }) });
      if (path === "/devices") return JSON.stringify({ status: 200, headers: {}, body: JSON.stringify({ devices: [lamp] }) });
      return JSON.stringify({ status: 404, headers: {}, body: JSON.stringify({ error: "not found", code: "not_found" }) });
    },
    log: () => "{}",
  });
}

const invoke = (tool: string, args: unknown = {}) => JSON.parse(handle("mcp.tool.invoke", JSON.stringify({ tool, arguments: args })));
const authed = (method: string, path: string) => JSON.parse(handle("http.request.authed", JSON.stringify({ method, path: `/api/plugin-ui/homekit/${path}`, body: "" })));

beforeEach(() => {
  settings = { bridge_url: "http://127.0.0.1:7782", bridge_token: "good" };
  deniedSettings = new Set();
  tokenFile = null;
  httpDenied = false;
  bridgeDown = false;
  calls = { http: [], readPath: [] };
  invalidateBridgeToken();
  install();
});

describe("component entry", () => {
  it("lists devices through the bridge with the token setting", () => {
    const v = invoke("homekit_list");
    expect(v.verdict).toBe("allow");
    expect(v.payload.devices.map((d: any) => d.name)).toEqual(["Desk lamp"]);
    expect(calls.http[0].url).toBe("http://127.0.0.1:7782/devices");
    expect(calls.readPath).toEqual([]);
  });

  it("falls back to the granted token file when the secret is not granted", () => {
    deniedSettings.add("bridge_token");
    tokenFile = "good\n";
    const v = invoke("homekit_list");
    expect(v.payload.devices).toHaveLength(1);
    expect(calls.readPath).toEqual([TOKEN_FILE]);
    expect(calls.http[0].headers?.Authorization).toBe("Bearer good");
  });

  it("reports a refused request as a grant problem, not a missing bridge", () => {
    httpDenied = true;
    const v = invoke("homekit_list");
    expect(v.verdict).toBe("allow");
    expect(v.payload.error).toMatch(/Peckboard refused the request/);
    expect(v.payload.code).toBe("network_denied");
  });
  it("serves setup state: rejected token, missing bridge (App Manager), refused address", () => {
    settings.bridge_token = "";
    tokenFile = null;
    const ok = authed("GET", "setup");
    expect(ok.payload.status).toBe(200);
    const body = JSON.parse(ok.payload.body);
    expect(body.health).toMatchObject({ reachable: false, auth_failed: true, token_source: "none" });
    expect(body.bridge.error).not.toMatch(/App Manager/);

    bridgeDown = true;
    const missing = JSON.parse(authed("GET", "setup").payload.body);
    expect(missing.bridge.status).toBe("failed");
    expect(missing.bridge.error).toMatch(/App Manager/);

    bridgeDown = false;
    httpDenied = true;
    const refused = JSON.parse(authed("GET", "setup").payload.body);
    expect(refused.health.denied).toBe(true);
    expect(refused.bridge).toMatchObject({ status: "failed" });
    expect(refused.bridge.error).toMatch(/Peckboard refused the request/);
  });

  it("serves the page without a host call", () => {
    const v = JSON.parse(handle("http.request.before", JSON.stringify({ method: "GET", path: "/plugin-api/v1/homekit" })));
    expect(v.payload.status).toBe(200);
    expect(v.payload.body).toMatch(/<!doctype html>/i);
    expect(calls.http).toEqual([]);
  });

  it("refuses an unknown tool", () => {
    expect(invoke("homekit_nope")).toEqual({ verdict: "cancel", reason: "homekit does not provide tool 'homekit_nope'" });
  });
});
