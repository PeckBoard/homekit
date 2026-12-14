import { describe, it, expect } from "vitest";
import manifest from "../manifest.json";
import pkg from "../package.json";
import { TOOLS } from "../src/tools";
import { uiRoutes, PAGE_PATH } from "../src/http";

const m: any = manifest;

describe("manifest.json", () => {
  it("keeps the id, matches the package version and declares every tool", () => {
    expect(m.id).toBe("homekit");
    expect(m.version).toBe(pkg.version);
    expect(m.mcp_tools.map((t: any) => t.name).sort()).toEqual(Object.keys(TOOLS).sort());
    expect(Object.keys(TOOLS).sort()).toEqual([
      "homekit_discover",
      "homekit_get",
      "homekit_hue_bridges",
      "homekit_hue_link",
      "homekit_identify",
      "homekit_list",
      "homekit_pair",
      "homekit_room_set",
      "homekit_rooms",
      "homekit_scene_recall",
      "homekit_scenes",
      "homekit_set",
      "homekit_unpair",
    ]);
  });

  it("declares exactly the routes the code serves", () => {
    expect(m.routes.authed.map((r: any) => `${r.method} ${r.path}`)).toEqual(uiRoutes());
    expect(m.routes.public).toEqual([{ method: "GET", path: PAGE_PATH }]);
    expect(m.ui.items).toEqual([expect.objectContaining({ kind: "sidebar", id: "homekit", path: PAGE_PATH })]);
  });

  it("keeps the settings ids and asks for the narrowest grant", () => {
    expect(m.settings.map((s: any) => s.id)).toEqual(["bridge_url", "bridge_token"]);
    expect(m.settings.find((s: any) => s.id === "bridge_token").secret).toBe(true);
    expect(m.capabilities.sort()).toEqual(["http", "paths", "secrets", "settings", "user-authority"]);
    expect(m.secrets).toEqual(["bridge_token"]);
    expect(m.network).toEqual({ hosts: ["127.0.0.1:7782"], origin_settings: ["bridge_url"], loopback: true });
    expect(m.paths).toEqual([{ prefix: "~/.config/homekit-bridge", mode: "read" }]);
    expect(m.concurrency).toBe(4);
    expect(m.deadline_secs).toBe(120);
    expect(m.exec).toBeUndefined();
  });
});
