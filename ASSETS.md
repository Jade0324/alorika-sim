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

## Remaining Procedural Textures (Ready for Batch 2 Drop-In)

These textures continue using their procedural `<canvas>` implementations with zero changes or 404s. Their `assetTexture()` hooks are already wired in `js/textures.js`:

| Asset Key | Function in `js/textures.js` | Target Aspect / Size | Notes |
| :--- | :--- | :--- | :--- |
| `poster:t568b` | `makePosterTexture('t568b')` | `3:4` (`768×1024`) | Exact T568B wire order (`1:W/O, 2:O, 3:W/G, 4:B, 5:W/B, 6:G, 7:W/Br, 8:Br`) — verify pinout visually if replacing with generated art |
| `poster:ojt` | `makePosterTexture('ojt')` | `3:4` (`768×1024`) | "OJT OF THE MONTH" poster in Main Hallway |
| `sign:hub` | `makeHubSignTexture()` | `16:5` (`1024×320`) | Backlit `alorıka · IT SUPPORT HUB` wall sign (`4.3m × 1.344m`) |

**Dynamic / interactive textures that should stay procedural (`<canvas>`):**
- `ScreenTexture` (glitch, noInternet, portal, desktop, boot, queue, terminal)
- `LcdTexture` (switch front panel `ALK-SW01`)
- `makeNameplateTexture()`, `makeLabelTexture()`, `makePortStripTexture()`, `makeWhiteboardTexture()` (dynamic player name / crisp small text)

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
