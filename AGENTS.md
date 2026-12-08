# AGENTS.md

Universal repository guide for AI coding agents (OpenAI Codex, Claude Code, Antigravity, Cursor, Copilot, etc.) working on **Scuba Map / Derinlik (Scuba Sim)**.

## Project Overview

A zero-dependency browser application combining two halves in one codebase:
1. **Scuba Map** (`js/editor/`): A 3D map editor for building 1:1 maps of real dive sites (Turkey: Kaş, Bodrum, İbrice/Saros), including dive routes, automatic briefing tours, and printable offline briefing cards.
2. **Derinlik / Scuba Sim** (`js/main.js`, `js/physics/`, `js/render/`): A physics-heavy, first-person scuba diving simulation (Bühlmann ZHL-16C decompression, buoyancy, ear equalization, wrist computer, day/night diving, bioluminescence, and Turkish marine ecosystems) that runs those maps.

### Non-Negotiable Constraints
- **No bundler, no `npm install`, no external runtime network requests.** Everything is plain browser ES modules. Three.js r160 (only used files) and fonts are vendored under `vendor/` and loaded via the import map in `index.html`. Offline PWA operation depends on zero external requests.
- **Language:** All user-facing UI strings, code comments, commit messages, `README.md`, and `docs/*.md` are in **Turkish**. Keep new user-facing text and comments in Turkish.
- **Never open `index.html` over `file://`** (ES modules require HTTP). Use `tools/serve.py`.
- **Keep MCP in sync with the editor:** Whenever a change affects what a map can express (objects, creatures, terrain ops, water/life settings, routes), update `tools/mcp/derinlik-maps.mjs` and `tools/mcp/guides/*.md` in the same change.
- **Preserve strict offline CSP:** `tools/build-static.mjs` generates Cloudflare Pages `_headers` with an auto-hashed inline importmap CSP (`default-src 'self'`, `script-src 'self' 'sha256-...'`, no `unsafe-inline` scripts). Never add inline scripts or `window.open()` HTML print popups; use DOM + `@media print` or Canvas2D data/blob downloads.

---

## Commands

```bash
npm start                              # python3 tools/serve.py --open (http://localhost:8123)
python3 tools/serve.py 8123            # local dev server without opening a browser
npm test                               # node --test — runs all tests/*.test.mjs
node --test tests/species.test.mjs     # run a single test file
node tests/physics.test.mjs            # physics realism checks with OK/FAIL lines
npm run build:static [outDir]          # build static PWA bundle (outDir must be empty; temp dir by default)
npm run mcp                            # run derinlik-maps MCP server over stdio
```

There is no linter or TypeScript checker. After editing any browser JS module (especially `js/editor/editor.js` or `js/main.js`), run:
```bash
node --check js/main.js js/editor/editor.js
```
A syntax error in an imported ES module silently prevents the app from booting.

---

## Architecture & Module Map

### Core Data & Persistence
- **`js/maps/core.js`** — Shared DOM/Three.js-free map engine imported by the game, the editor, Node tests, and the MCP server. Owns `FORMAT = 'derinlik-map'`, `VERSION = 1`, `encode`/`decode`, `OBJECTS`, `STRUCTURES`, `MIXES`, `WATER_PRESETS` (water colour = absorption only), `waterOptics` (visibility model: per-channel contrast `exp(−k·r − s·(r/V)²)`, `s` solved so the best channel hits `VIS_CONTRAST` = 2 % at exactly V; visibility changes haze, never water colour) + `opticsFar` (underwater draw distance), `sunShadowHeights` (per-column terrain sun-shadow threshold for the refracted underwater sun path, computed once per map in the sim), `REGIONS`, `solarPositionTurkey`, all terrain algorithms (`brush`, `ramp`, `bendTerrain`, `carveLine`, `levelTerrain`, `rockCluster`, `applyContours`, `paintRule`, `scatter`, `placeAlongLine`, `resizeMap`), the sand-type layer (`m.sand` Uint8 per cell, 0 = map default `terrain.sandTone`, 1–4 = `SAND_IDS` white/default/dark/volcanic; `paintSand`, `sandColorAt`, brush op `'sand'`), the solid-rock surface (`surfaceHeight` / `surfaceSampler` / `solidTopAt` = `max(baseHeight, rock top)`; used by `profile` and `routeDepth`; drawn profiles go through `smoothProfile` so rock tops don't make jagged spikes, while readouts such as max/end depths stay raw), `routeLegs`/`routeScore`, the dive start modes (`m.boat`; shore entry `m.entry` + `entryStand`; drop-off `m.drop` {x, z, heading} via `dropOf` — the dive starts on the boat at the drop point and `world.js` drives the boat along `boatPath` (grid A* avoiding water < 2.5 m) to `m.boat` (pickup) once the diver descends, with throttle-driven engine/propeller audio in `audio.js`), `validate`, `mapToSite`/`mapSummary`, and top-down `previewRGBA`. **Put map/terrain/route logic here, not in the editor.**
- **`js/maps/rocks.js`** — THREE-free rock shape module shared by `props.js` (meshes), `world.js` and `core.js` (solid tops). Fixed-seed variants `ROCK_SHAPES` (rock/boulder/slab/wallrock; independent of the map seed), `rockDeform`, object `lift` (vertical offset in m, encoded as the 8th object array item; lifted stones float with a `bottom`, and the solid index exposes `topBelow`/`ceilAbove`/`blocks` so `world.js` collision lets divers swim under them), per-variant top heightmaps (`shapeTop`) and `buildSolidIndex(objects, seed, baseH)` which replicates `world.js` instance placement (variant `hq(x·100, z·100, seed) % n`, tilt, scale). If you change rock placement or deformation in `world.js`/`props.js`, change it here too or creatures/depths will drift off the visible rock.
- **`js/storage.js`** — IndexedDB storage layer (`derinlik-db`) for personal maps, unsaved drafts, reference images, and cached map thumbnails, with automatic one-time migration from legacy `localStorage` (`derinlik.maps`, `derinlik.draft`, `derinlik.ref.*`) and a graceful `localStorage` fallback.
- **`js/brand.js`** — App names (`APP_NAME`, `GAME_NAME`) and `MASTER_SHA256` (replaced with `null` in static builds).
- **`js/config.js`** — Gear/tank/gas/conservatism constants, `waveHeight`, `ambientPressure`, and empty runtime `SITES` registry (populated lazily as `SITES['map:<id>']`).

### App Shell, Simulation & UI
- **`js/boot.js` → `js/pwa.js` → `js/main.js`**:
  - `pwa.js` registers `sw.js` only in static builds (`<html data-hosting="static">`) and shows the install gate on mobile browsers outside standalone mode (`?kurulum`, `?kurulum=ios`, `?kurulum=android`).
  - `main.js` manages the state machine (`editor` | `menu` | `boat` | `dive` | `debrief`), lazy map loading (`loadCatalog()` loads only metadata; `ensureMap()` fetches JSON on demand), day/night lighting (`isNight()`, `applyLighting()`), simulation loop, audio/HUD/wrist/touch wiring, and `window.__sim` debug helpers.
- **`js/physics/`** — `diver.js` (buoyancy, neoprene compression, anisotropic drag), `breathing.js` (respiration, SAC, CO₂), `ears.js` (equalization, lock, rupture, caloric vertigo), `deco.js` (Bühlmann ZHL-16C + GF). `tests/physics.test.mjs` enforces realism ranges.
- **`js/computer.js`** & **`js/ui/`** — Wrist dive computer logic (`computer.js`), 3D wrist canvas renderer (`ui/wrist.js`), menus (`ui/menu.js` with Day/Night selection), mobile landscape touch controls (`ui/touch.js`), hand animations (`ui/hands.js`), HUD (`hud.js`), WebAudio procedural sound (`audio.js`).

### Rendering & Turkish Marine Life
- **`js/render/world.js`** — Builds terrain (whole mesh for editor + 32-cell chunks for underwater culling), tiled rock/Posidonia `InstancedMesh`es with distance LOD (`updateLod`), per-instance rock LOD in the sim (`setDynamicRocks` / `updateDynamicRocks`: underwater outside the editor, each rock variant is one near + one far `InstancedMesh` filled each frame from CPU frustum + `camera.far` culling; the editor keeps the tiled meshes because selection relies on `userData.oi`), tiled Posidonia shell carpet, Dakota wreck/structures, collision spheres/boxes, boat/anchor, and `creatureStatics` (static selectable editor meshes for placed creatures).
- **`js/render/water.js`** — `patchMaterial()` injects underwater Beer–Lambert light attenuation, caustics, sway, shell carpet mask, and creature vertex animations (`fish`, `ray`, `moray`) into `MeshStandardMaterial` via `onBeforeCompile`. Also provides `createSky` (day + starry night moon sky via `uNight`), `createSurface` (waves + Snell's window), `setSunShadow` (uploads `sunShadowHeights` as a half-float texture; patched materials and light shafts read it via `uwSunLit`; off in the editor), and `PostFX` (underwater scatter with the `waterOptics` contrast model + distance blur, light shafts in a separate half-resolution pass `SHAFT_FRAG` with a screen-fixed jitter, near-dense steps, footprint-based noise LOD and terrain shadow, volumetric torch beam `uTorch`, fisheye lens, vertigo/pain/narcosis). Keep `waterOptics`/`opticsTransmit` and the shader transmission formula identical.
- **`js/render/species.js`** — Pure data module (DOM/Three.js-free, tested in `tests/species.test.mjs`) defining 16 roaming/schooling Turkish species (native + Lessepsian invasive) and 8 placeable resident/territorial species (`orfoz`, `muren`, `ahtapot`, `aslan`, `iskorpit`, `vatoz`, `bocek`, `caretta`), plus regional (`kas`, `bodrum`, `ibrice`) and seasonal (`warmth`) ecosystem planners. `map.life.species` (optional; edited by the editor's **Canlılar** tool `Z` and MCP `set_life`) switches a map from automatic suggestion (`suggestSpecies`) to an explicit list: school species get a level 0–3 (`SCHOOL_LEVELS`), residents an extra auto-spawned count 0–5 on top of hand-placed ones. Legacy `life.turtle` / `life.invasives` are only read in automatic mode and are dropped once a list exists (`core.js` `cleanLife`). It also carries species ID data (`speciesInfo`, `SPECIES_NOTES`, `COLLECTION_IDS`, `canonicalSpecies`), `expectedSpecies(map)` (day/night lists for the briefing card and the sim site screen), `mergeCollection` for the persistent species collection (localStorage `derinlik.koleksiyon.v1`, menu **Tür Koleksiyonu**), and behaviour tags (`curious`, `PREDATORS`, `PREY`).
- **`js/render/fauna-tex.js`** & **`js/render/fauna-geo.js`** — Cached procedural 256×128 Canvas2D species textures and parametric lofted 3D fish/fin/anatomy geometries (lionfish spines, moray eel, octopus, stingray, lobster, squid, Caretta).
- **`js/render/life.js`** — `School` (`InstancedMesh` with day/night shelter & torch reactions), `ResidentActor` (habitat-authentic resident behaviors in a separate `residentsGroup`), `Biolum` (nighttime fin-kick bioluminescence suppressed when torch is on), `createSnow`, `Bubbles`, `Silt`. Diver reactions are visual only: calm divers attract `curious` schools, kicks/silt scare fish and hide residents, Caretta flees and emits a `caretta` ethics event, venomous species emit `venom:<id>` (`drainEvents()` → HUD banner). `updateHunts` makes barakuda/akya periodically chase a prey school; `spot()` feeds main.js's look-to-identify species card. Placement (`buildLife`): on maps with a route, schools and auto-spawned residents pick home points within 16 m of the dive line (start → route points → pickup boat on drop-off maps) ~90% of the time; maps without a route sample the whole map. Debug: `__sim.life.debug.forceHunt()`.
- **`js/render/surfaces.js`**, **`props.js`**, **`dakota.js`** — Procedural triplanar PBR textures, detailed rock/coral/benthic/structure geometries, and C-47 Dakota wreck pieces.

### Map Editor (`js/editor/`)
- `editor.js`: Core editor state, 3D scene/OrbitControls/fly/diver preview, pointer/keyboard tool dispatch, undo/redo, file dialogs.
- `constants.js`: Icons, `TOOLS`, `MIX_LABELS`, `LAYERS`, sliders/chips/toggle UI helpers, depth & reference shaders.
- `panels.js`: Right property panel (including `Harita (I)` ecosystem/invasives/bioluminescence controls), measure/profile chart, layers/history popovers, command palette (`Ctrl/⌘+K`), shortcuts dialog.
- `welcome.js`: Home screen, thumbnail grid (IDB cached or pre-rendered `maps/thumbs/<id>.png`), draft recovery, onboarding.
- `touch.js` & `gestures.js`: Mobile drawers, touch camera/tool router, virtual joystick, pure multi-touch math (`tests/gestures.test.mjs`).
- `ref-image.js`: Georeferenced satellite/chart overlay persisted in IndexedDB.
- `briefing-math.js`, `briefing.js`, `briefing-card.js`: Dual-view (underwater/overview) automatic dive briefing tour and offline 1920×1080 Canvas2D briefing poster (PNG download, Web Share, CSP-safe `@media print` PDF).

---

## Critical Gotchas & Invariants

1. **`patchMaterial` cache key (`js/render/water.js`):** Every new shader option in `patchMaterial(mat, opts)` **must** be included in `mat.customProgramCacheKey()`, or Three.js will silently reuse the wrong compiled program.
2. **Editor `applyLayers()` vs. Editor/Sim Creature Swap:** `editor.js`'s `applyLayers(all)` traverses `scene` and sets `o.visible` on every object having `userData.layer`. Static editor creatures (`world.js` `creatureStatics`) and live animated resident actors (`life.js` `residentsGroup`) each live under a dedicated **parent `THREE.Group` without `userData.layer`**, toggled via `world.setCreatureStaticsVisible(state === 'editor')` and `life.setResidentsVisible(state !== 'editor')` in `applyLighting()`. Never put `userData.layer` on those parent groups.
3. **Night mode must never darken the editor:** `isNight()` in `js/main.js` explicitly returns `false` when `state === 'editor'`. Always go through `applyLighting()`.
4. **Mobile CSS pointer events:** `#editor > * { pointer-events: auto }` overrides plain `.class { pointer-events: none }`. Any mobile overlay that must pass touches to the canvas needs an `#editor .class` selector.
5. **Quality profiles (`js/quality.js`):** `world.js` and `life.js` read `Q` at build time, so quality changes rebuild the scene (`editor.rebuildScene()`). Keep draw calls and triangle counts respectful of `Q.fish`, `Q.fishFar`, `Q.shells`, `Q.shadow`, and underwater `camera.far` culling. Fauna LOD (`life.js`): `life.update` gets `env.cam` + `env.viewFar` (camera.far); schools beyond it go dormant (centre keeps wandering, fish are neither simulated nor drawn, they re-form inside the fog on wake), are frustum-culled via a per-frame bounding sphere, thin toward `Q.fishFar` with distance and switch to `speciesGeometry(id, true)` (low-poly) past 16 m; residents beyond `viewFar + 8` freeze and hide.
6. **Official maps lock & deploy:** Maps live in `maps/<id>.json` (`official: true` maps are `oasis-banko`, `bodrum-pacoz`, `bodrum-kargi`, `ibrice-cehennem`, `ibrice-cennet`). `serve.py` enforces `X-Map-Password` for official maps and blocks dot-paths & `maps/kaynak/`. Every push to `main` triggers `.github/workflows/deploy-pages.yml` (`npm test` → `npm run build:static` → Cloudflare Pages `busas-maps`).
7. **Ground vs. surface:** Terrain-editing tools (sculpt rings, anchors, `brush`) work on `heightAt` / `baseHeight`. Everything that *reads a depth or rests on the bottom* (creatures, residents, corals on rocks, diver collision, silt, editor cursor/measure/route/pick, briefing camera, MCP route depths) uses the surface: `world.surfaceAt` / `core.surfaceHeight`. Solid rock types have no collision spheres; `collide` uses the surface and its gradient. Silt (`main.js`) takes its colour from `world.sandColorAt` under the diver.
8. **Service Worker delta cache (`sw.js` + `tools/build-static.mjs`):** `build-static.mjs` auto-scans `js/`, `css/`, `vendor/`, `icons/` into `ASSETS` and official `maps/*.json` into `MAP_ASSETS`. New JS modules under `js/` are picked up automatically; always verify with `npm test` (which runs `tests/static-build.test.mjs`).

---

## Test Suite (`tests/*.test.mjs`)

| Test file | Covers |
| --- | --- |
| `tests/physics.test.mjs` | Bühlmann NDL/deco plan, neutral weight, fin speed, SAC, ear rupture |
| `tests/species.test.mjs` | Turkish species catalog, Kaş vs. İbrice ecosystems, invasives toggle, map roundtrip |
| `tests/briefing.test.mjs` | Briefing track math for open/loop/empty routes on official maps |
| `tests/dakota.test.mjs` | C-47 Dakota wreck pitch/roll persistence & Paçoz terrain invariants |
| `tests/route.test.mjs` | Route leg ground depth, closed loop, legacy note migration |
| `tests/gestures.test.mjs` | Pure multi-touch pinch, twist, and two-finger tilt math |
| `tests/storage.test.mjs` | IndexedDB CRUD, one-time `localStorage` migration, quota fallback |
| `tests/optics.test.mjs` | Visibility definition (2 % contrast at V), colour/visibility decoupling, terrain sun-shadow heights |
| `tests/surface.test.mjs` | Rock top heightmaps, solid rock surface in route depths, sand-type paint/encode/colour |
| `tests/mcp.test.mjs` | MCP server stdio protocol, `list_maps`, `save_path` traversal guard |
| `tests/static-build.test.mjs` | `build-static.mjs` bundle, CSP `_headers`, thumbs, `sw.js`, `serve.py` security |

For detailed Turkish architecture & map-format documentation, see [`docs/mimari.md`](docs/mimari.md) and [`docs/mobil-plan.md`](docs/mobil-plan.md).
