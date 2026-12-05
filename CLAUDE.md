# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A browser app with two halves that share one codebase: a **map editor** for building 1:1 maps of real dive sites, and **Derinlik / Scuba Sim**, a physics-heavy first-person scuba simulation that plays those maps. It is plain ES modules, so there is no bundler and no `npm install`. Three.js r160 (only the files used) and the fonts are vendored under `vendor/` and loaded via the import map in `index.html`; there are no external requests, which the offline PWA relies on. UI text, comments, commit messages and the README are in Turkish; keep new user-facing strings in Turkish.

## Commands

```bash
npm start                              # python3 tools/serve.py --open, http://localhost:8123 (next free port if taken)
python3 tools/serve.py 8123            # same server without opening a browser (.claude/launch.json uses this)
npm test                               # node --test, runs every tests/*.test.mjs
node --test tests/route.test.mjs       # a single test file
node tests/physics.test.mjs            # the physics test also runs as a plain script and prints OK/FAIL lines
npm run build:static [outDir]          # static bundle (outDir must be empty; a temp dir by default)
npm run mcp                            # derinlik-maps MCP server over stdio
```

There is no linter or type checker. Never open `index.html` from `file://`, because ES modules won't load that way.

## Architecture

- **`js/maps/core.js` is the shared map model.** It holds the map format (`FORMAT 'derinlik-map'`, `encode`/`decode`), the object catalogue (`OBJECTS`, `STRUCTURES`, `MIXES`), the terrain operations (`brush`, `ramp`, `bendTerrain`, `carveLine`, `levelTerrain`, `rockCluster`, `applyContours`, `scatter`, …), routes and entry points, and `mapToSite()`, which turns a map into the "site" object the simulation runs. The game, the editor and the MCP server all import it. Put terrain or map logic here, not in the editor.
- **`js/main.js` is the app shell and game loop.** It wires the renderer, the post-processing, the diver physics, the HUD, the menu and the editor. It also handles lazy map loading and persistence:
  - with `tools/serve.py`, through `/api/maps`;
  - in static mode (`<html data-hosting="static">`), through `maps/index.json` (lightweight catalog + `site` summary + pre-rendered `maps/thumbs/<id>.png`) plus IndexedDB via `js/storage.js` (auto-migrating legacy `localStorage` keys `derinlik.maps`, `derinlik.draft`, `derinlik.ref.*`, with `localStorage` fallback).

  Startup loads only the catalog (`loadCatalog()`) with zero map JSON downloads and zero 3D scene builds until a map is opened or the simulation menu is entered (`ensureMap()`). Maps register at runtime as `SITES['map:<id>']`; `js/config.js` `SITES` starts empty. `window.__sim` exposes internals for debugging (`renderer`, `post`, `scene`, `camera`, `editor`, `diver`, `teleport`, `cam`, `bench`).
- **`js/editor/` is the map editor**, split across focused modules: `editor.js` (core state, 3D scene/navigation, pointer/keyboard tools, file dialogs), `constants.js` (icons, tool definitions, shaders, panel primitives), `panels.js` (right panel, measure/profile, layers/history pops, command palette, shortcuts), `welcome.js` (welcome screen, thumbnail cards, draft recovery, onboarding), `touch.js` (mobile drawers, touch camera/tool router, virtual joystick), `ref-image.js` (reference image overlay & storage), `briefing-math.js` (pure route-track & pose math, tested in `tests/briefing.test.mjs`), `briefing.js` (dual-view underwater/overview automatic dive briefing tour), `briefing-card.js` (offline 1920×1080 Canvas 2D briefing card PNG/Share/Print-PDF generator), and `gestures.js` (pure touch math). Small UI preferences live in localStorage `derinlik.*` keys; large data (personal maps, drafts, reference images, cached thumbnails) live in IndexedDB (`js/storage.js`).
- **The rendering is split across these files:**
  - `render/world.js` builds terrain, objects, Posidonia (instanced blades plus "shell" layers) and collision from a map, and throws if there is no map.
  - `render/water.js` holds `patchMaterial()`. It injects underwater lighting, caustics, sway and the shell mask into `MeshStandardMaterial` via `onBeforeCompile`, and its cache key must include every option. The same file has `PostFX`: absorption, the fisheye lens and vertigo/narcosis/pain uniforms.
  - `render/surfaces.js` generates textures procedurally. `render/props.js` builds the object meshes and `render/life.js` the fish and particles.
- **The physics lives in `js/physics/`:** `diver.js` (buoyancy and drag), `breathing.js`, `ears.js` (equalising, rupture, vertigo) and `deco.js` (Bühlmann ZHL-16C + GF). `js/computer.js` is the wrist computer logic and `js/ui/wrist.js` draws it. `tests/physics.test.mjs` checks the realism ranges (NDL, neutral weight, fin speed, SAC), so physics changes must keep it passing.
- **Entry and PWA:** `index.html` loads `js/boot.js`, which runs `js/pwa.js` first and then dynamically imports `main.js`. `pwa.js` registers `sw.js` only in the static build, and shows a full-screen install gate on phones and tablets that open the HTTPS site in a browser instead of as an installed app (`?kurulum`, `?kurulum=ios` or `?kurulum=android` forces the gate for testing). `build-static` generates `maps/thumbs/<id>.png`, Cloudflare Pages `_headers` (strict CSP with auto-hashed importmap), and fills `sw.js` `VERSION` (content hash), `ASSETS` (app shell + catalog + thumbnails) and `MAP_ASSETS` (official map JSONs cached in a separate delta cache `scuba-map-maps-v1` so only changed/new maps download on update); a new version shows a "Yeni sürüm hazır" toast. The mobile roadmap and its decisions are in `docs/mobil-plan.md`. `js/device.js` decides mobile (phone/tablet UA, iPadOS via touch points) and sets `html.is-mobile`; mobile CSS lives under `.is-mobile` and `js/editor/touch.js` (`setupMobile()` drawers, ⋯ menu that re-parents the Dosya/Katmanlar/Kontur/Geçmiş pops, no simulation). `?mobil` forces mobile mode on desktop for the session (`?mobil=0` turns it off). Touch input lives in `js/editor/touch.js` (capture-phase pointer listeners take `pointerType === 'touch'` events, run camera gestures via pure math in `js/editor/gestures.js`, tested in `tests/gestures.test.mjs`, and forward single-finger tool use to `onPointerDown` with a fake event after a short delay; long press = Alt-click for flatten/pin/route). Raycasts after moving the camera mid-gesture need `syncCam()` (camera orientation otherwise updates only on the next frame).
- **Mobile overlays and touch:** `#editor > * { pointer-events: auto }` overrides a plain `.x { pointer-events: none }`, so overlay containers that must let touches through to the canvas (joystick box, depth chip, minimap on mobile) need `#editor .x` selectors. After any edit to `editor.js`, run `node --check js/editor/editor.js`, because a syntax error there silently stops the whole app from booting.
- **Quality:** `js/quality.js` holds the Düşük/Orta/Yüksek profiles (pixel-ratio cap, shadow map size or none, Posidonia shell layer count, fish multiplier) for desktop (`prefs.quality`, sim settings) and mobile (`prefs.mquality`, ⋯ menu, default Orta). `world.js`/`life.js` read `Q` at build time, so a change on mobile calls `editor.rebuildScene()`. On mobile `main.js` steps quality down one tier after two 4 s windows under 24 fps, skips the sim's boot scene and stops rendering in portrait. Also on mobile: frames are capped at ~60 fps and drop to ~30 after 1.5 s with no input and a still camera (`mobileIdle`); the shadow map is centred on an 8 m grid and redrawn only when that centre changes or every 4th frame; light shafts use `Q.shafts` steps (`uShaftSteps`).
- **`js/brand.js`** holds the app names and the SHA-256 hash of the master password.

## Maps and the official lock

- Maps are stored as `maps/<id>.json`. Optional companions are `<id>.refs.json` (reference-image registration) and `<id>-onizleme.png`. Source images go in `maps/kaynak/`, and deleted maps move to `maps/.trash/`.
- `"official": true` maps are locked: `serve.py` rejects writes and deletes without the `X-Map-Password` header (env `DERINLIK_MAP_PASSWORD`, or the hash). The lock only prevents accidental overwrites; it is not a security boundary.
- In the static build, official and published maps are read-only, and visitors' own maps live only in their browser's localStorage.
- **Deploy:** every push to `main` runs `.github/workflows/deploy-pages.yml`, which tests, runs `build:static`, then runs `wrangler pages deploy` to the Cloudflare Pages project `busas-maps`. The build replaces `brand.js` with `MASTER_SHA256 = null` and publishes only the `official` maps. To update the live official set, commit the map JSON and push to `main`.

## MCP server (keep it in sync with the editor)

- `tools/mcp/derinlik-maps.mjs` is a dependency-free MCP server registered in `.mcp.json`. It writes straight to `maps/` and skips the password.
- It hot-reloads `js/maps/core.js` when that file changes. New or renamed tools need a client restart.
- The know-how for building maps lives in `tools/mcp/guides/*.md` (`genel`, `uydu-cizim`, `izobat`, `resif`, `doldurma`), served through the `guide` tool, resources and prompts. The skills `.claude/skills/derinlik-harita` and `.agents/plugins/...` only point at it.
- When an editor feature or a map-format change affects what a map can express, update the matching MCP tool and guide in the same change.
