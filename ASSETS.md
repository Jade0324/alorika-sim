# Alorika Tech Support Simulator — Asset Pipeline & Handoff Guide

This document describes the static texture assets added in Batch 1, how they integrate with the existing procedural Three.js pipeline, and conventions to keep everything cleanly aligned with the rest of the codebase (including automated Playwright verification).

---

## Architecture & Design Alignment

The simulator originally generated every texture procedurally on `<canvas>` in `js/textures.js`. Batch 1 introduces a **hybrid asset layer** designed to preserve all existing guarantees:

1. **Zero build step / vanilla ES modules**: No bundler, no extra dependencies — uses Three.js's built-in `THREE.TextureLoader`.
2. **Synchronous return & `mergeStatic()` safe**: `assetTexture(assetKey, makeFallback, opts)` in `js/textures.js` returns a `THREE.Texture` immediately with `colorSpace`, `anisotropy`, `wrapS/T`, and `repeat` configured. Because `mergeStatic()` in `js/rooms.js` buckets static meshes by material reference, the loaded GPU texture automatically appears on merged meshes with **zero extra draw calls**.
3. **WebGL2 `texStorage2D` safe**: Assets listed in `TEXTURE_ASSETS` load directly via `THREE.TextureLoader` instead of mutating a smaller pre-uploaded `CanvasTexture` (which would trigger WebGL2 `INVALID_VALUE: texSubImage2D` dimension errors).
4. **Automatic procedural fallback**: If an asset key is not in `TEXTURE_ASSETS`, or if a file fails to load (`onError`), `makeFallback()` draws the original procedural canvas texture. Every `TX.make*Texture()` function keeps its existing signature and behavior.
5. **Zero-404 rule (Playwright-safe)**: `TEXTURE_ASSETS` **must only list files that exist on disk** in `assets/textures/`. Unlisted keys immediately use the procedural canvas with zero HTTP requests, keeping the browser console free of 404 warnings.
6. **Reduced draw calls**: `poster()` in `js/rooms.js` now caches one `MeshStandardMaterial` per poster `kind`, allowing `mergeStatic()` to batch duplicate posters (`values` ×3, `safety` ×2, `osi` ×2, `t568b` ×2) — saving **5 draw calls** compared to before.

---

## Batch 1 Asset Inventory (`assets/textures/`)

Total disk footprint: **~1.57 MB** across 10 optimized JPEG textures.

### Architectural & Furniture Surfaces (Seamless Tileable, Power-of-Two)

| Asset Key (`TEXTURE_ASSETS`) | File | Size | Layout | Applied In (`js/rooms.js`) | `repeat` & World Scale |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `floor:hub` | `assets/textures/floor-carpet-hub.jpg` | `1024×1024` | 2×2 quarter-turn dark navy carpet tiles | `M.floorHub` (`12m × 10m`) | `[10, 8]` (~60 cm per tile) |
| `floor:cubicle` | `assets/textures/floor-carpet-cubicle.jpg` | `1024×1024` | 2×2 quarter-turn charcoal carpet tiles | `M.floorCub` (`12m × 8m`) | `[10, 7]` (~60 cm per tile) |
| `floor:raised` | `assets/textures/floor-raised-server.jpg` | `1024×1024` | 2×2 perforated raised server tiles | `M.floorEquip` (`12m × 10m`) | `[10, 8]` (~60 cm standard access tile) |
| `floor:vinyl` | `assets/textures/floor-vinyl-hallway.jpg` | `1024×1024` | 8-row honey-oak LVT planks | `M.floorHall` (`24m × 4m`) | `[10, 2.5]` (~1.2 m × 17 cm planks) |
| `surface:desk` | `assets/textures/desk-wood.jpg` | `1024×1024` | Light oak horizontal wood laminate | `M.deskTop` (`1.6m × 0.75m`) | `[1, 1]` (grain along desk width) |
| `surface:fabric` | `assets/textures/partition-fabric.jpg` | `512×512` | Slate-blue heathered basketweave | `M.partition` (`2.1m × 1.35m`) | `[2, 1.5]` (crisp in Workbench Back View) |
| `surface:ceiling` | `assets/textures/ceiling-tile.jpg` | `512×512` | 2×2 acoustic drop-ceiling panels | `M.ceiling` (`24.4m × 22.4m`) | `[20, 18]` (~60 cm × 60 cm grid) |

### Office Wall Posters (Full-Bleed 3:4 Portrait)

All wall posters in `js/rooms.js` use `w = 0.75, h = 1.0` (exact `3:4` aspect ratio) with `roughness: 0.65`.

| Asset Key (`TEXTURE_ASSETS`) | File | Size | Placement (`js/rooms.js`) |
| :--- | :--- | :--- | :--- |
| `poster:safety` | `assets/textures/poster-safety.jpg` | `768×1024` | IT Hub west wall, Equipment Room east wall |
| `poster:osi` | `assets/textures/poster-osi.jpg` | `768×1024` | Hallway south wall, IT Hub east wall |
| `poster:values` | `assets/textures/poster-values.jpg` | `768×1024` | Hallway north wall, IT Hub west wall, Cubicle A west wall |

---

## Batch 2–4 Asset Inventory (`assets/textures/`)

Total disk footprint across **all 19 optimized JPEG textures** (Batches 1–4): **~2.18 MB** (zero 404s, every file verified valid JPEG under budget, cached offline via `sw.js`).

### New Surfaces, Signage, Windows & Posters (Batches 2–4)

| Asset Key (`TEXTURE_ASSETS`) | File | Size | Placement / Usage |
| :--- | :--- | :--- | :--- |
| `surface:wall` | `assets/textures/wall-plaster.jpg` | `512×512` (11.5 KB) | Matte drywall stipple across all office walls (`M.wall`, `repeat: [6, 2]`) |
| `surface:esd` | `assets/textures/esd-mat.jpg` | `1024×512` (74.2 KB) | ESD repair bench anti-static mat (`M.esdMat`, ruler grid & ESD mark) |
| `surface:cardboard` | `assets/textures/crate-cardboard.jpg` | `512×512` (35.1 KB) | Corrugated kraft base composited under live shipping labels in `makeBoxTexture()` |
| `window:skyline` | `assets/textures/window-skyline.jpg` | `1280×720` (221.4 KB) | 5 sunlit 3rd-floor corporate skyline windows (4 south Cubicle A/B + 1 east Hallway) |
| `sign:hub` | `assets/textures/sign-it-hub.jpg` | `1024×320` (39.2 KB) | Backlit `alorıka · IT SUPPORT HUB` wall sign (`4.3m × 1.344m`) |
| `sign:coffee` | `assets/textures/sign-coffee.jpg` | `1024×576` (62.8 KB) | Framed `IT FUEL STATION · KAPENG BARAKO · HYDRATION BAR` sign above coffee/water counter |
| `poster:t568b` | `assets/textures/poster-t568b.jpg` | `768×1024` (153.4 KB) | Exact T568B wire order (`1..8` visually verified); centered behind RJ45 Crimping Station (`z = -6.8`) & Cubicle B |
| `poster:pc-anatomy` | `assets/textures/poster-pc-anatomy.jpg` | `768×1024` (112.1 KB) | CPU / DDR4 RAM / GPU / NVMe / Motherboard / PSU diagram above SW PC Parts Lab (`x = 3.0`) |
| `wallpaper:alorika` | `assets/textures/wallpaper-alorika.jpg` | `1024×576` (45.9 KB) | Composited asynchronously into `ScreenTexture` (`desktop` mode) with instant canvas fallback |

### New Procedural Textures & PBR Lighting (`js/textures.js`, `js/rooms.js`, `js/main.js`)

- **PBR Environment Reflections (`RoomEnvironment`):** Generated once at startup via `THREE.PMREMGenerator` for realistic metallic/glass specular highlights on racks, aluminum mullions, brushed doorway frames, monitors, and desks (toggleable in Settings → `High-Quality Reflections`).
- **Daylight & Lighting Polish:** Added opposite cool sky fill `DirectionalLight`, subtle atmospheric hallway fog, brushed aluminum ceiling troffer bezels with additive floor light pools, and warm daylight floor bounce decals (`makeSunPoolTexture()`) in front of all 5 skyline windows.
- **Architectural & Living Office Textures (procedural Canvas2D, zero extra HTTP requests):**
  - `WallClockTexture`: real-time local analog clocks in the Main Hallway and IT Support Hub.
  - `makeServerMeshTexture()`: perforated dark anodized steel server cabinet front doors.
  - `makeWalnutTexture()`: rich wood grain for lounge bench, coffee counter, and corkboard frame.
  - `makeFloorDirTexture()`: dark-navy `ALORIKA · FLOOR 3 DIRECTORY` architectural plaque below the hallway clock.
  - `makeCorkboardTexture()`: `FLOOR 3 IT ROSTER` pinboard with lab reminders and pastel sticky notes.

**Dynamic / interactive textures that stay procedural (`<canvas>`):**
- `ScreenTexture` (glitch, noInternet, portal, desktop, boot, queue, terminal, postError, postOk, dnsError)
- `LcdTexture` (`ALK-SW01`), `OjtPosterTexture` (dynamic #1 leaderboard champion), `WallClockTexture`
- `makeNameplateTexture()`, `makeLabelTexture()`, `makePortStripTexture()`, `makeWhiteboardTexture()`

---

## How to Add or Replace an Asset

1. Save an optimized `.jpg` (or `.png`/`.webp` if transparency is needed) into `assets/textures/`:
   - Repeating surfaces: square power-of-two (`512×512` or `1024×1024`), orthographic, flat lighting, zero vignette/shadows.
   - Posters: `768×1024` (`3:4` portrait), full-bleed (no frame/wall background — `rooms.js` adds the 3D frame).
2. Add the key → relative path entry in `TEXTURE_ASSETS` at the top of `js/textures.js`.
3. If the tile count inside a repeating texture changes (e.g., 1×1 vs 2×2), adjust the `repeat` tuple in `createMaterials()` inside `js/rooms.js` so physical scale stays realistic (~60 cm tiles).
4. Keep `make*Texture()` fallback canvases intact so offline/partial setups never break.

---

## Code Changes Made in This Batch

- **`assets/textures/*`** *(new)*: 10 optimized JPEG textures (7 seamless architectural/furniture surfaces + 3 office posters).
- **`js/textures.js`**:
  - Added `TEXTURE_ASSETS` manifest and `assetTexture(assetKey, makeFallback, opts)` helper using `THREE.TextureLoader`.
  - Updated `makeHubSignTexture`, `makePosterTexture`, `makeCarpetTexture` (optional 4th `assetKey` param, backwards-compatible), `makeRaisedFloorTexture`, `makeVinylTexture`, `makeCeilingTexture`, and `makeFabricTexture` to route through `assetTexture()`.
  - Added `makeDeskWoodTexture()` with procedural wood-laminate fallback.
- **`js/rooms.js`**:
  - Wired `M.floorHub`, `M.floorCub`, `M.floorEquip`, `M.floorHall`, `M.deskTop`, and `M.partition` to the updated texture helpers and calibrated `repeat` values for 2×2 tile physical scale.
  - Added `posterMats` map in `buildWorld()` so duplicate posters reuse one material and merge cleanly in `mergeStatic()`.
- **Untouched**: Gameplay state machines (`tickets.js`), interactions/hitboxes (`interactions.js`), player physics (`main.js`), audio (`audio.js`), HUD/phone (`phoneUI.js`), and PHP/MySQL API (`api/*`, `schema.sql`) were not modified.

---

## Follow-up Changes After Batch 1 (Claude)

- **Ceiling brightness** (`createMaterials()` in `js/rooms.js`): the ceiling faces downward, so the hemisphere light gave it only the warm "ground" tint and `ceiling-tile.jpg` rendered muddy brown. The ceiling material now reuses its texture as an `emissiveMap` (`emissiveIntensity: 0.55`) so the tiles read as bright acoustic panels. Keep this in mind if you swap the ceiling texture: a darker image will also make the emissive term darker.

---

## Verification Results (Batch 1)

Verified live with headless Edge + SwiftShader (Playwright), driving the game with real mouse clicks projected onto the 3D objects:

- **Assets:** all 10 `assets/textures/*.jpg` requests returned HTTP `200`. No 404s, no failed requests, no WebGL warnings from the texture path.
- **Console:** zero page errors or game console errors across the full playthrough. The only messages were SwiftShader "GPU stall due to ReadPixels" warnings, which come from the test's own screenshots.
- **Gameplay regression:** tickets #101, #102 and #103 all still complete end to end. Mistakes are counted, each result saves to MySQL, and the leaderboard loads.
- **Draw calls:** 91 on the start screen (was 92 before Batch 1). The predicted drop to ~86 did not happen, most likely because the duplicate posters were already merging through the shared geometry/material buckets. Either way, ~90 draw calls and ~14k triangles is comfortably within budget for integrated GPUs.
- **Visual check:** carpet, raised floor, vinyl, desk wood, partition fabric and the three posters all look correct at their calibrated `repeat` scales. Only the ceiling needed the follow-up fix above.
- **Database:** the test rows (`Playtest Bot`) were deleted, so the leaderboard starts empty.

### Checks for any future batch

1. Every new `TEXTURE_ASSETS` entry must exist on disk (zero-404 rule).
2. Re-run the playthrough and confirm HTTP `200` for each asset and an empty problems list.
3. Look at the hub, Cubicle A, the Equipment Room and the Cubicle B back-panel view. Surfaces that face downward or sit in shadow may need an emissive term, like the ceiling.
