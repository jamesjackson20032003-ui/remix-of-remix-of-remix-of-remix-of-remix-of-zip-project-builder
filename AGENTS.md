<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->


## Architecture
- Chaos Mode uses a pure optional scheduler with country-object deadlines, bounded expedition shares and the existing rebellion/transport/treaty systems — normal play stays unchanged and world churn avoids per-frame land scans.
- Game simulation lives in `src/game/state.ts` (pure, no DOM) and terrain generation in `src/game/terrain.ts`; rendering is separate in `src/game/render.ts` — keeps the sim testable and renderers swappable.
- Scenarios are data in `src/game/scenarios.ts` — additions need no engine changes.
- Scenario factories separate capital starts and scenario economy overrides from historical ownership — preserves normal combat.
- Historical vector scenarios use a country ownership table, a cached raster and optional playable mask; initialization swaps the chosen country into player slot zero — preserves existing combat, AI and controls.
- Atlantic alone generates gameplay rivers/fords; real-map rivers and mountain spines are projected into `Terrain.mapLines` as overlay visuals only — keeps borders passable.
- Tactical overlays draw on a separate overlay canvas via `drawOverlay` in `src/game/render.ts`, reading sim state only — keeps the pixel map cheap to repaint.
- Historical map land and ownership are rasterized separately, then unresolved land-edge pixels inherit adjacent ownership — prevents antialiasing seams from becoming water or blocking borders.

- Vector-map scenarios register bounds, ownership function and loading text in `src/game/historicalMaps.ts`; the shared rasterizer takes bounds as a parameter — adding a map needs only a data file and a registry entry.
- Scenario-defined `initialWars` launch after country selection or spectator start — historical opening fronts stay data-driven and survive player-ID remapping.
- The public game route is explicitly prerendered at build time — `/` ships as static HTML while interactive play hydrates in the browser.
- US state scenarios rasterize Census-derived us-atlas states and world-atlas neighbors through a shared mainland Mercator projection plus Alaska/Hawaii insets — real state borders align with Canada, Mexico and the Caribbean.
- Distant attacks share the transport lifecycle with explicit target and land/sea mode; land transit leaves third countries unchanged and peace recalls transports — attacks only begin after arrival.
- Culture rebellions live in `src/game/cultures.ts` (grid, unrest, revolts) with per-map seed tables in `cultures.data.ts`; the sim only stores the optional state on `GameState` — keeps rebellion mechanics data-driven and engine-neutral.
- Geographic capital metadata is projected into terrain once; original city identity stays fixed across occupation and player-ID remapping — avoids fictional relocated capital labels.
- Capital sieges and city supply checks live in a pure simulation module; ordinary fronts, naval landings, and cleanup respect the same fortifications — prevents capture bypasses.
- Every country with land gets one capital and one secondary city (half-strength siege); real coordinates are used when known and on its land, otherwise a labeled placeholder cell; US states use a state city table projected through the inset-aware USA projector — keeps every country mechanically consistent without map-specific engine branches.
- Online audio uses CDN asset pointers and opt-in playback with source and license credits; speech recordings are labeled as speech — avoids autoplay and false historical-music claims.
- Each scenario carries an ISO `startDate`; the UI clock derives the date from the sim tick (one day per tick) — no extra sim state.
- God mode only grants the user extra powers; AI war/peace logic runs identically to normal play.
- Atlas maps share ownership rasterization, date-line-aware projection and period sovereign tables — fills regional edges and keeps colonies consistent.
- Flow sampling and incremental border tracking live in a pure simulation module; persistent war pairs are separate from Fronts armies and the animation clock drives Flow independently of economy ticks — keeps engine switching, diplomacy and smooth rendering consistent.
- Historical snapshot borders (GPL-3.0) are fetched at runtime in `historicalSnapshots.ts`, never bundled, and only override ownership where a polygon name resolves to a scenario empire — keeps licensing separate and falls back to existing rules offline.
- Regional boundary membership uses winding-independent planar polygon lookup with bounding boxes; all German divided-era scenarios share one state-boundary lookup — prevents GeoJSON winding from inverting countries and eliminates duplicate artificial frontiers.
- Reference corrections preserve dates; Umayyad uses geographic frontier data, not wrong-century snapshots — avoids chronological errors.
- County scenarios use licensed administrative polygons — preserves real boundaries independently of combat.
- Seeded raster texture changes improvised tribe pairs and 1812 US/tribal frontiers before cities; snapshot owners stay fixed — protects real borders and coasts.
- Standalone HTML bundles the same Game and styles via scripts/export-html.ts; maps and fonts are embedded, snapshots remain online — avoids preview drift.
- Subdirectories (e.g. src/game) have their own AGENTS.md; read it before changing files there.
- Diplomacy uses pure treaty predicates and structured monotonic event snapshots; dedicated React dialogs and queued banners consume them without pausing simulation — prevents combat bypasses and duplicate alerts.
- Tokens combat builds a step-local ordered defender index after movement and AI; map labels coalesce geometry updates by wall-clock time — avoids global combat scans and catch-up redraw spikes without changing game rules.
- Country rename/recolor lives in pure `src/game/customize.ts`; the customisation dialog suspends simulation and signals an immediate full map, label and HUD refresh — IDs, treaties and combat stay untouched; switching country mid-game (pure `src/game/switchCountry.ts`) swaps every empire-ID reference between slot 0 and the target after confirmation — the map never resets and the old country stays AI-run.
- Flags use immutable empire identity; cached visual relief never changes combat geography — preserves identity and rules.
- Flag sources cascade: a picker choice (`Empire.flagPick`), curated era art, Wikimedia era catalogue, the OpenFront library (files in public/flags/of, generated `openfrontFlags.data.ts`; only era-specific named realms auto-match, ISO entries never do), bundled `flag-icons` ISO set, then FlagCDN, behind the era-year table in `src/game/flagCodes.ts`; failed loads walk the fallback list down to heraldry — huge coverage without anachronisms or bundle bloat.
- The Map Studio (`src/components/studio/*`, lazy-loaded) edits a pure `CustomMapData` grid in `src/game/customMap.ts` (templates in `customTemplates.ts`, IndexedDB saves in `customMapStore.ts`); playing converts it to an ordinary `Scenario` with `customMap`, custom SVG flags (`flagDesign.ts`) and colony parents applied as puppets after slot swapping — custom maps reuse every engine without special cases.
- Map Studio shares one panel body between the desktop sidebar and the phone bottom sheet; phones get a bottom tool bar instead of the side rail — one source for country editing at every screen size.
- Unit counters get flags through `drawOverlay`'s `flagSrc` callback (the same lookup Game uses for labels) and fall back to national colour while loading — rendering stays free of flag resolution.
- Map display layers are a pure `DisplaySettings` record in `src/game/displaySettings.ts` (presets + localStorage); compose/GL shader take only the map-texture subset and `drawOverlay` reads `OverlayUI.layers` — each layer toggles independently with no sim changes.
- Map size is one whole-number area multiplier (`CONFIG.mapScale`, pure helpers in `src/game/mapSize.ts`) passed into `generateTerrain`; Studio templates cap it lower and the closest zoom scales with grid area — one knob drives grid size without engine branches.
- Travel speeds, weapon ranges and whole-grid scan intervals scale via `distanceScale`/`areaScale` in `src/game/mapSize.ts` (1 at default size and below) — crossings take the same real time on big maps without changing small-map rules.
- Water crossings (sea, lakes, unforded rivers) for divisions and leader legions share pure `src/game/crossings.ts`; `marchPath` with `boats` plans water at fleet cost so units board at the shore instead of only detouring by land, and hostile landings carry an extra cost so own/allied coast wins when near — one rule for every unit type.
- Leaders live in pure `src/game/leaders.ts` (state on `GameState.leaders`, created lazily when play starts) as map units whose legion is a share of the national army; legions plan roads with the divisions' `marchPath` at division pace and, in Tokens combat only, run the division assault rules themselves; engines read only `commandMult`/`courtDefense`/`legionDefense`/`rulerRecruitMult` and report captures via `noteCapture(cell)`, which drives legion losses; names resolve via `leaderNames.ts` (curated rows by alias + year, then cultural generator) — keeps leaders engine-neutral and data-driven.
- Flag, leader-portrait images live as committed files under public/ (pointer JSONs keep metadata but point at /flags/...) — Lovable asset URLs are project-scoped and break on remix.
- Defeat continuation reuses the pure switchCountry and spectate transitions with the existing world; territory share never ends simulation — preserves map history and combat across player changes.
- Reject countryless ownership maps during game creation and guard player settings against a missing slot zero — invalid or retained initialization state must show map recovery instead of crashing.
- Custom flag uploads are browser-rasterized into embedded PNG data and stored in the existing flag design/flagSvg model; exported SVGs allow only raster data URLs — makes saved/shared maps self-contained without project-scoped URLs or executable uploaded markup.
- Country news shares the leaderboard's top-bar layout; its dismissal lifecycle lives in a tested frontend hook — keeps placement collision-free and timing independent of simulation.

- Factions, reputation and subsidies live in pure `src/game/factions.ts`, derived from the total-alliance graph; the "alliances as one state" display only remaps palette colours, bloc borders, label names and flags — member countries keep separate IDs, armies, treasuries and peace.

- Population weights use only cities, irregular city blobs and meandering soft-edged roads (never straight; incl. nearest foreign capitals), biome and relief — rivers carry no settlement weight.
- Demographics live in pure `src/game/demographics.ts` with sourced period series and sovereign overrides; cell population transfers incrementally and casualty accounting records explicit pool reductions, never troop transfers or construction — keeps density, country switching and every combat engine consistent without per-frame scans.
- Biome sampling adds a degree-space domain warp plus woodland/grassland mosaic patches over the atlas (never relief-driven alpine) — zoomed-in maps get organic detail at the same real-world scale as world maps.
- `biomes.ts` shares a cached 18-class grid between terrain, workers and demography; the compact CC BY-SA atlas uses coastline-registered Robinson sampling before population initialization, with organic fallback only for fictional geography — prevents render/simulation drift and per-frame calibration.
- Population rendering uses a geography-only display field and cached stipples; local civilian hops use cached urban/road weights, cross peaceful borders with incremental national accounting, and animate a bounded movement history — keeps migration fast, continuous and independent of political masks.
- Overlays cache ink/stipples and batch 120 dots; hybrid views retain politics; impact revisions repaint instantly. Geographic devastation survives conquest without resetting residents; missile losses reduce real pools to prevent refill.
- Markets: pure modules; simulation RNG prevents desync.
- Walk implementation and dev probes: see `src/components/AGENTS.md` — keeps scene guidance local.
