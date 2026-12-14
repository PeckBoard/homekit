# HomeKit — Peckboard Plugin

Control HomeKit accessories from Peckboard — lights, plugs, switches,
thermostats, locks, blinds, garage doors, fans and sensors — on a live device
page, and let agents read and set them through MCP tools.

- **Page**: every paired device with its live state (polled every 3 s) and a
  control per characteristic: on/off toggle, brightness / hue / saturation /
  color-temperature sliders, thermostat target temperature + mode dropdown,
  lock / unlock, window-covering and garage position, fan speed, and read-only
  sensors (temperature, humidity, contact, motion, battery, …). Discover,
  pair (setup code), rename, identify, unpair.
- **Philips Hue**: link a Hue Bridge from the Discover tab; its lights show
  up as devices grouped by room, with room on/off + brightness and scenes.
- **Agents**: `homekit_list`, `homekit_get`, `homekit_set`,
  `homekit_discover`, `homekit_pair`, `homekit_unpair`, `homekit_identify`,
  `homekit_hue_bridges`, `homekit_hue_link`, `homekit_rooms`,
  `homekit_room_set`, `homekit_scenes`, `homekit_scene_recall`.
- **homekit-bridge**: the plugin is a thin client. The HomeKit controller
  (HAP pair-setup, encrypted sessions, event subscriptions, mDNS browsing)
  is the local `homekit-bridge` Node daemon on `127.0.0.1:7782`
  (`peck-plugins/homekit-bridge`, contract in its `BRIDGE_API.md`). Pairings
  (keys) live in the bridge's data dir, not in Peckboard.

A Peckboard **component plugin** (TypeScript on the plugin SDK, QuickJS
backend): `manifest.json` declares what it may do, `peck-plugin-build` turns
`src/index.ts` into `dist/homekit.wasm`. The page UI (`ui/`) is bundled by
`scripts/bundle-page.mjs` into a git-ignored module spliced into the served
HTML. Stability: **experimental** (stated in the registry entry; the component
manifest has no stability field).

```bash
npm ci            # also bundles the page (prepare)
npm test          # vitest (name resolution, value coercion, setup codes, tools vs a fake bridge, setup decisions, Hue rooms/scenes, the component entry against fake host functions)
npm run build     # dist/homekit.wasm (needs `peck-plugin` on PATH or PECK_PLUGIN)
npm run typecheck # plugin + ui/
```

## Pairing Caveats

- **One owner at a time.** A HomeKit accessory pairs with one controller
  "family". An accessory in Apple Home shows up in Discover as **Owned by
  another controller** — remove it from the Home app (or factory reset it)
  first, then pair it here. Unpairing here frees it again, so it can go back
  to Apple Home.
- **IP accessories only.** HomeKit over Wi-Fi / Ethernet (mDNS `_hap._tcp`).
  Bluetooth LE and Thread accessories are not supported, nor is exposing
  devices *to* Apple Home.
- **Setup code**: the 8-digit `XXX-XX-XXX` code from the accessory's label,
  box or manual (dashes optional). The page validates it inline; the
  accessory itself rejects a wrong one.
- **Not discovered?** (another subnet, mDNS filtered) — use **Add by address**
  on the Discover tab with the accessory's IP, HAP port and device id (mDNS
  TXT `id`).
- Unpairing an unreachable accessory offers **Forget anyway** (bridge
  `?force=1`); the accessory still thinks it's paired, so factory reset it
  before adding it to Apple Home.

## Philips Hue

Hue lights come in through a **Hue Bridge** linked to homekit-bridge (CLIP v2,
local network only); they stay in the Hue app and Apple Home — nothing is
unpaired.

- **Link**: Discover → **Hue Bridge** lists bridges found on the network.
  **Link** opens a dialog asking you to press the round button on the bridge
  and polls for 30 s (every 2 s); if the button isn't pressed in time it says
  so and offers **Try again**. A bridge discovery can't see: **Bridge not
  listed? Link it by address** (IP, bridge id optional). **Unlink** forgets the
  key and removes its lights from Devices.
- **Devices**: Hue lights are ordinary device cards (power, brightness, color,
  color temperature) with a **Hue** badge, grouped by room. Each Hue room and
  zone header has a power toggle, a brightness slider, and its scenes as
  chips (click to recall). HomeKit and room-less devices sit under **Other**.
  Hue lights have no Unpair — unlink the bridge instead.
- **Agents**: Hue lights work with `homekit_list` / `homekit_get` /
  `homekit_set` by name; rooms and scenes have their own tools (below).

## Bridge Setup

On page load (and when a tool finds the bridge unreachable) the plugin probes
`GET /health` on the bridge with the token. Install homekit-bridge with **App
Manager** (app `homekit-bridge`; it needs Node.js ≥ 20, app `node`): the page's
banner links there when the bridge on the default URL doesn't answer, and
**Retry** probes again. Since 1.0 the plugin no longer installs the bridge
itself: programs a component plugin runs are confined to their call and to
granted directories, and installing a systemd user service would step outside
that. Without a systemd user manager, start it by hand:
`homekit-bridge --token-file ~/.config/homekit-bridge/token`.

**Upgrades.** Philips Hue needs homekit-bridge **0.2.0** or newer. When the
bridge on the default URL is older, the banner says so and links to App
Manager; a bridge on a non-default URL is only reported as outdated.

## Capabilities

| Capability       | Why                                                                                                       |
| ---------------- | --------------------------------------------------------------------------------------------------------- |
| `http`           | The homekit-bridge JSON API: the origin in setting `bridge_url`, `127.0.0.1:7782` (the default), loopback |
| `settings`       | `bridge_url`, `bridge_token`                                                                              |
| `secrets`        | `bridge_token`                                                                                            |
| `paths`          | Read `~/.config/homekit-bridge` (the token file the bridge's install writes)                              |
| `user-authority` | The authenticated page API                                                                                |

A bridge on another machine of the local network needs the LAN flag, which the
plugin does not request.

## Settings

| Key            | Default                           | Notes                                                                 |
| -------------- | --------------------------------- | --------------------------------------------------------------------- |
| `bridge_url`   | `http://127.0.0.1:7782`           | homekit-bridge daemon; written only by an admin in Settings            |
| `bridge_token` | `~/.config/homekit-bridge/token`  | secret; sent as `Authorization: Bearer`. Empty (or not granted) = read `~/.config/homekit-bridge/token` (a custom `XDG_CONFIG_HOME` needs this setting); never logged or sent to the UI |

## MCP Tools

| Tool                | Arguments                                              | Notes |
| ------------------- | ------------------------------------------------------ | ----- |
| `homekit_list`      | —                                                      | Devices with connection state and compact values per service (`{on: true, brightness: 60}`, enum labels like `heat` / `locked`) |
| `homekit_get`       | `device`, `refresh?`                                   | Every visible service/characteristic with value, writability, unit, min/max/step, enum options |
| `homekit_set`       | `device`, `characteristic`, `value`, `service?`        | See below |
| `homekit_discover`  | `refresh?`                                             | Each accessory as `paired` / `available` / `owned_elsewhere` |
| `homekit_pair`      | `accessory`, `setup_code`, `name?`, `address?`, `port?`| `accessory` = discovered id or name; refuses `owned_elsewhere` with the fix |
| `homekit_unpair`    | `device`, `force?`                                     | Frees the accessory for Apple Home |
| `homekit_identify`  | `device`                                               | Blink / beep |
| `homekit_hue_bridges` | `refresh?`                                           | Hue Bridges seen + linked ones (id, address, linked, connected, light count) |
| `homekit_hue_link`  | `bridge?`, `address?`                                  | One link attempt; until the button is pressed returns `waiting_for_link_button` with "press the link button, then call again" |
| `homekit_rooms`     | —                                                      | Hue rooms and zones with `on`, `brightness`, light names |
| `homekit_room_set`  | `room`, `on?`, `brightness?`                           | Whole room / zone at once (0–100) |
| `homekit_scenes`    | `room?`                                                | Hue scenes, optionally of one room |
| `homekit_scene_recall` | `scene`, `room?`                                    | `room` is required when the scene name exists in several rooms |

`device` is a name (exact, then unique substring) or id (colons optional).
`homekit_set` resolves `characteristic` as the friendly HAP type (`on`,
`brightness`, `hue`, `saturation`, `color-temperature`, `target-temperature`,
`target-heating-cooling-state`, `lock-target-state`, `target-position`,
`target-door-state`, `rotation-speed`, `active`, …), its description, a
shorthand (`power`, `mode`, `lock`, `position`, `speed`, `temperature`, …) or
`"aid.iid"`. Read-only matches are skipped; when a device (e.g. a HAP bridge)
has several matches, the error lists them and `service` (name, type, or a
bridged accessory's name) picks one. Values are checked before anything is
sent: booleans take `true`/`false`/`on`/`off`, numbers must be in range (floats
snap to `step`), enums take the number or the label (`heat`, `cool`, `auto`,
`off`, `locked`, `unlocked`, `open`, `closed`, …) and must be in the
accessory's valid values. The result carries the value read back after the
write.

Example: `{"device": "Desk lamp", "characteristic": "brightness", "value": 60}`.

## UI API

All routes are authenticated (`/api/plugin-ui/homekit/...`, JSON in/out).
Errors: `{error, code?, field?}` — `code` is the bridge's error slug, `field`
names the offending input (pair form). A bridge 401 is returned as 502.

| Route                                  | Bridge call                              |
| -------------------------------------- | ---------------------------------------- |
| `GET setup` / `POST setup/retry`       | `GET /health`                            |
| `GET devices`                          | `GET /devices`                           |
| `GET devices/:id?refresh=1`            | `GET /devices/{id}?refresh=1`            |
| `PUT devices/:id` `{name}`             | `PATCH /devices/{id}`                    |
| `DELETE devices/:id?force=1`           | `DELETE /devices/{id}?force=1`           |
| `POST devices/:id/characteristics`     | `POST /devices/{id}/characteristics`     |
| `POST devices/:id/identify`            | `POST /devices/{id}/identify`            |
| `GET discover?refresh=1`               | `GET /discover?refresh=1`                |
| `POST pair`                            | `POST /devices/pair` (code validated first) |
| `GET hue/bridges?refresh=1`            | `GET /hue/bridges?refresh=1`             |
| `POST hue/link` `{bridge_id?, address?}` | `POST /hue/link` (one attempt; 409 `link_button_not_pressed`) |
| `DELETE hue/bridges/:id`               | `DELETE /hue/bridges/{bridge_id}`        |
| `GET hue/groups`                       | `GET /hue/groups`                        |
| `POST hue/groups/:id` `{on?, brightness?}` | `POST /hue/groups/{id}`              |
| `GET hue/scenes?group_id=`             | `GET /hue/scenes?group_id=`              |
| `POST hue/scenes/:id/recall`           | `POST /hue/scenes/{id}/recall`           |

A Hue call answered with 404 by a homekit-bridge older than 0.2.0 comes back
as code `bridge_outdated`.

## End-to-End Checks

- Peckboard's plugin smoke scenario `scripts/plugin-smoke/homekit.json` (in
  the Peckboard repository) installs and grants the component on a scratch
  server against a fake bridge and a scratch home directory: every capability,
  the token file through the granted path, and a request the narrowed grant
  refuses.
- `test/fixtures/fake-bridge.mjs` implements `BRIDGE_API.md` in memory (a lamp,
  a thermostat, an offline lock; discovery with a free and an Apple-owned plug;
  pairing accepts `111-22-333`; an unlinked Hue Bridge whose "link button" is
  `POST /_test/press-link-button`; a third argument `old` emulates
  homekit-bridge 0.1.0). `test/e2e/page-check.mjs` drove the 0.x page through
  the old sideloaded `plugins/homekit.wasm` and approval route; it needs the
  registry install and `POST /api/plugins/homekit/grants` before it runs
  against 1.0.
