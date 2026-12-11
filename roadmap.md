- [x] Implement and verify Chaos Mode: 60–120 second country/pact breaks at 1x speed, 250 living-country ceiling, regional/flag identities, global campaigns and cross-cultural leaders (92 passing tests and live desktop/phone checks); other features deferred until @@.
- [x] Enlarge the Atlantic playable grid to roughly ten times its current area.
- [x] Recolor unclaimed land green.
- [x] Make rivers impassable except at fords, consistently for both player and AI.
- [x] Draw empire names along curves.
- [x] Verify gameplay and rendering on desktop and mobile.
- [x] Restore the original remix's random broad-front expansion and warfare while retaining bridge-only crossings.
- [x] Match open-land expansion to the uploaded original: random repeated draws capture up to 35% of the reachable border per tick.
- [x] Add cached vector WW2 Europe, 1939 terrain and editable country ownership.
- [x] Initialize claimed countries and tap-to-select player without changing gameplay rules.
- [x] Add New map choice on the start screen and menu, retaining Atlantic.
- [x] Verify both maps, country selection, water, and existing gameplay tests.
- [x] Correct Poland’s pre-invasion 1939 outline and verify neighboring ownership without changing gameplay.
- [x] Remove raster water seams between WW2 countries and keep all country names upright and visible.
- [x] Assign the WW2 map's clipped northern and southern land to its historical countries and restore curved names.
- [x] Scale WW2 country names with territory size and add recognizable national colors.
- [x] Add a switchable 1939 political-atlas map style.- [x] Slow wars into grinding front lines confined to the target country.
- [x] God mode: choose wars, peace and alliances between any countries.
- [x] Atlantic: random country names and spawn locations each game.
- [x] Add a Modern Europe (2026) scenario on the existing Europe map.
- [x] Reduce game lag.
- [x] God mode can be played as an observer with no country.
- [x] Make AI-started wars rare.
- [x] Add Pacific 1941 and Napoleonic 1805 scenarios.
- [x] Add Korean War 1950, Three Kingdoms China c. 220, and American Civil War 1861 scenarios.
- [x] Start historical wars on their borders and make warfare quicker.
- [x] Prerender the complete game at `/` as static HTML.
- [x] Match Korea, Three Kingdoms, Civil War and Pacific maps to the uploaded reference images (shapes and historical colors).
- [x] Add an Americas map (North + South America).
- [x] Add a British Isles map (England, Wales, Scotland, Northern Ireland, Ireland).
- [x] Verify all new and updated maps in the browser.
- [x] Add the missing historical occupants to empty regions (Korea: USSR/Japan; Three Kingdoms: Xianbei, Qiang, Silla, Baekje; Civil War: Canada, Mexico, territories, Caribbean, Alaska/Hawaii; British Isles: France, Isle of Man).
- [x] Make all unclaimed background land green in every map.
- [x] Re-verify all maps and tests.
- [x] Add modern Asia with red China, orange India and distinct country colors.
- [x] Add accurate USA states in varied blue shades, including Alaska and Hawaii.
- [x] Add routed distant land troops and coastal boat attacks for player, AI and god mode.
- [x] Verify new maps, transport arrivals, peace cancellation and existing gameplay.
- [x] Fill Asia's visible African countries and add Canada, Mexico and Caribbean countries around the USA states.

- [x] Add Modern Africa, Colonised Africa, and Modern World scenarios.
- [x] Increase war frequency and front speed globally for more chaotic games.
- [x] Verify new maps and existing game behavior.

- [x] Reduce lag further.
- [x] Make each country render in one solid color and show the owner on hover.
- [x] Fill empty land on Africa maps with the right countries.
- [x] Add Vietnam 1968, Eurasia, Cold War Europe 1961, WW2/modern Atlantic, Southeast Asia, and Oceania with complete land ownership.
- [x] Place named capitals accurately, fortify cities and send reserves to retake them; later requested big-country collapse supersedes the former no-collapse rule.
- [x] Add licensed online period music with playback controls and verify maps and capital battles.
- [x] Culture-based rebellions (spec upload): culture grid, unrest, revolts, liberation, tint, actions, setting, tables, tests.
- [x] Smooth 60fps gameplay.
- [x] Atlantic colonial-era version (modern already exists).
- [x] Pause menu.
- [x] Fill empty land on all maps (Three Kingdoms neighbours named).
- [x] Make city names smaller and reveal them only when zoomed in.
- [x] Give every country a secondary major city with half-strength capital effects.
- [x] Merge pause and settings into one menu.
- [x] Restyle country rendering to match the uploaded HOI4 map reference while preserving country colors.
- [x] In-game clock per map (1 day per 0.1s), separate pause button and menu.
- [x] WW1 Europe 1914, NATO Europe 2026, Colonial World 1750, Mongol Eurasia 1259 maps.
- [x] AI keeps declaring wars in god mode and normal play.
- [x] Match the four uploaded historical map references with simplified historical borders, change NATO to 1960, and add modern Levant and Middle East maps; verify all six maps and regional play/pause.
- [x] Add a selectable World 1790 scenario with Spanish American territories unified under Spain.
- [x] Add a selectable WW2 World 1939 scenario with period empires and opening wars.
- [x] Add a selectable Falklands War 1982 regional scenario.
- [x] Verify ownership, scenario selection, gameplay startup, and tests.
- [x] Add default Flow combat, border sampling, costs, cleanup, pace/speed, player pushes and Fronts switching while retaining diplomacy and supply.
- [x] Make rebellion disabling available on every map and enforce original/country-based rebel names.
- [x] Verify Flow, rebellion rules and existing game tests and preview (67 tests passed; live controls and disabled manual revolutions checked).
- [x] Add the start-screen bridge switch and geographic nearby-island reach without ocean-spanning bridges.
- [x] Run ten-minute Flow simulations, city/collapse regression checks and bridge validation across all 32 scenarios; 78 game tests pass.
- [ ] Compare bridges and fighting with the reference video (blocked: no video file attached).
- [x] Add playable UK/Ireland county and Umayyad circa 750 maps from the supplied references; verify boundaries and game startup.
- [x] Texture improvised tribal boundaries with map-specific jagged outlines, preserve real/colonial borders, and irregularize the 1812 tribal enclave; verify tests and play.
- [x] Flow treasury economy: income, war drag, battle funds, city banks, bankruptcy, coin UI.
- [x] Bridges: minimum spanning tree, 2 cells wide, water-only curved paths.
- [x] Enable visible water bridges by default on every map.
- [x] Rework the top bar: everything fits and stays clickable at all widths, leaderboard rows jump to a country's capital.
- [x] Make capitals and cities easier to capture (softer garrisons, defense and siege times).

- [x] Flow coins trickle in every tick toward the per-second rate; coin income doubled.
- [x] Period-accurate gap filling on every historical map (no modern countries in past eras; stateless areas shown as regional Tribes), plus 1790, 1259, 1805, 220 and 1939 fixes.
- [x] Add Dark Ages 800 capital-start setup, realm table, economy and victory overrides; verify startup and tests.
- [x] Add Corporate 2100, Africa 1960, Rome 117, Mali 1325, Germany 1949, War of 1812, Philippines provinces and Capital Defense scenarios.
- [x] Add a normal Dark Ages 800 map with claimed historical realms alongside Capital Start.
- [ ] Correct reference-map borders using geographic outlines, preserve scenario dates, and verify ownership and playable rendering.
  - [x] Replace British Isles cutoffs with ONS polygons and share real German state boundaries across divided-era maps; browser-verified British Isles and 103 passing game tests.
  - [x] Add reference-guided Roman, Mali and 1812 frontier control points, AD 800/1300 snapshot support, 1939 date protections, and province edge-ID repair.
  - [ ] Complete Mongol 1259 frontiers and remaining straight-cutoff fallbacks; ancient control-point borders remain approximate.

- [x] Export the entire preview game as public/landgrab.html; verified preview styling, map chooser, country selection, advancing dates and pause on counties, Umayyad and WW2 Europe from a local file (no page errors).
- [x] Add Tokens combat with discrete divisions, localized battles, orders and safe engine switching.
- [x] Verify Tokens simulation, existing combat tests and live play.
- [x] Upgrade Tokens with city depots, physical marches, city-connected supply, recovery and entrenchment.
- [x] Draw continuous war fronts, operational counters, supply routes and battle effects; verify live play.

- [x] Tokens: human-like AI, 3+ divisions per front, splitting, varied routes
- [x] Reduce Tokens lag with cached marches, bounded front assignment and throttled pickets; verify battles and regression tests. (pathBudget/assaultBudget/captureLimit/sweepMaxShare caps, per-owner-pair treaty memo in tokenLogistics)
- [x] Tokens: forward military bases and beachheads, divisions stay on the front, small reinforcement convoys on winding routes, interdiction, no tiny counters.

- [x] Missiles: state, craters, launch and target selection, drawing and impact effects.
- [x] Air defense: SAM sites (range, interception chance, cooldown in config), saturation salvos, missiles reach across water and only damage infrastructure; battle sounds toggle moved into the Menu.
- [x] Two-tier SAM envelope (radar 36 / engagement 26), distance-based interception 80%→50%, 2-shot magazine then reload, interceptor missile sprites with smoke trails and flak bursts.
- [x] AI countries build silos and SAM sites and strike each other across land and water, coordinating strikes with allies.
- [x] Smarter AI wars: weighed declarations, no suicidal multi-front wars, opportunistic attacks, peace when overstretched.
- [x] AI wars and AI missile strikes stay off the player; more AI-vs-AI wars (staggered, no dogpiles); peacetime silo/SAM buildup and missile deterrence in war decisions.
- [x] Colours-only map option (no names, border shading, guards, radar or markers) and a smaller bottom controls panel.
- [x] Implement treaty tiers, country diplomacy menu, non-aggression safeguards and queued event pop-ups; verify combat and live diplomacy.
- [x] Reduce Tokens lag with local combat lookups and less repeated simulation work; throttle map-label calculations and verify live play and regression tests. (per-step defender bucket cache in tokens.ts, label geometry coalesced by wall clock in Game.tsx)
- [x] AI fights the player: war declarations on the player, counter-attacks, reinforcements, missiles at the player
- [x] Customise countries: rename and recolour any country; change country via restart pick
- [x] Alliances: allies keep reinforcing shared wars; peaceful similar-strength neighbours sign non-aggression pacts
- [x] Mid-game country switch without restarting (needs a full ID swap across armies, treaties and supply) — src/game/switchCountry.ts + tests, wired into the game.
- [x] Repair customisation menu access, immediate paused-map updates, colour selection and safe restart confirmation; verify tests and live editing.
- [x] Apply cached topographic relief and coastal styling to every map without changing combat geography.
- [x] Accelerate ocean transports and draw compact travelling dots; preserve marching and landing safety.
- [x] Add era-aware authentic flag assets, randomisation and individual rerolls throughout country screens; unverified periods show a neutral badge.
- [x] Reduce raster uploads and repeated overlay work; run regression tests and desktop/mobile live checks.
- [x] Hybrid flag sources: full offline modern-country set plus FlagCDN backup, era-guarded; US state flags on the USA map.
- [x] Cull off-screen map repaints on 4x maps, add an in-game FPS meter, and measure phone frame rates.
- [ ] Cut simulation cost per tick on 4x maps (now the main cause of low phone frame rates). Still open: labels and city supply already run in the worker, so the remaining cost is the per-tick economy/combat work itself.
- [x] Study OpenFront-style loading/performance; speed up page start, map loading and per-tick pocket/supply work.
- [x] Optional: GPU (WebGL) territory drawing with small dirty-strip uploads, and simulation in a background worker (OpenFront's two big tricks). — glMap.ts + simWorker.ts, both attached in Game.tsx with synchronous fallback.
- [x] Standardise every map to one base size, add a Balanced (2×) detail option and cap Ultra at 1800×1500.
- [x] Free-roam camera again, and unlimited silos, SAM sites, cities and forts (silos also in peacetime).
- [x] Missiles strike across the whole enemy country (capital most often, then cities/air defence/silos, then deep interior), for computer countries and auto silos.
- [x] Multi-front wars: computer countries push on every bordering enemy at once; twice as many, half-size army counters and doubled base reinforcements.
- [x] Import the OpenFront/FrontWars flag library (1,128 flags) and add a searchable flag picker to Customise countries.

- [x] Remove the encirclement (pocket) feature.
- [x] Make topographic biome-coloured terrain the default look on every map.
- [x] Compact, phone-friendly Map Studio: bottom tool bar with More menu, slide-up countries sheet, slim header with overflow menu, small brush pill and zoom pill.
- [x] Tokens units (divisions, reinforcement columns, border guards) show their country's flag.
- [x] Add a Display settings tab that toggles each "Colours only" layer separately.

- [x] Map size slider 1x–20x (bigger world) in the Display tab.
- [x] Let zooming in go much closer, on every map size.
- [x] Turn rulers and field marshals into map units with their own legions (march, fight, fall, succession).
- [x] Map Studio: edit each country's ruler and field marshals (name, title, traits, stars, troops).
- [x] Max Stirner: hire popup with portrait, wandering counter on the map, portrait in the leaders panel.
- [x] Leader tests: trait effects (Iron Wall, Recruiter, Blitz, Stateless Raider), map-maker staff and corps sizes, saved-map cleaning, and Stirner breaking free then being hired. (The land-taking tests in every combat mode now pass.)
- [x] Correct the stale missile test: a city strike now takes 85% of a division on the impact cell and removes those soldiers from the national pool.
- [x] Remove map-control victory cutoff and verify continued play past 70%.
- [x] Offer country switching or spectating after defeat without resetting the world; verify both choices.
- [x] Add whole-image flag uploads in country customization and Map Studio.
- [x] Add movable uploaded image layers to the flag designer; verify save/export and live controls.
- [x] Place country news beside the leaderboard and verify each popup disappears after 10 seconds (10-second lifecycle covered by the useEventDismiss test).

- [x] Rename marshals to generals, add Army counters setting (Standard/Compact/Minimal), stronger river defence.

- [x] Add sourced period population in millions, biome density, population-based recruitment, home-biome combat, military/civilian deaths, density layer and country statistics; all 465 tests pass and player warfare, density switching and phone layout verified. Unsupported historical entities and local administrative regions use explicitly labeled biome-based estimates.
- [x] Match the population reference with native rose stippling, preserve river channels and mountain relief, and mask countryless land; verified phone/desktop rendering, actual canvas release/conquest pixels, player switching, and all 478 tests.

- [x] Calibrate all scenarios to the 18-biome reference; share cached geography between simulation and terrain. All 494 tests pass; modern phone and Roman desktop play verified; large-grid calibration is one-time, cached thereafter. The atlas is a generalized ecological reference, not a reconstruction of ancient climate.

- [x] Borderless population, city/road-driven local migration, fast war flight and animated movement; 123 relevant tests pass, British Isles population view and England–Scotland war verified live.
- [x] Optimise migration-dot rendering and add political underlays to population and biome views; 68 tests pass, saved toggle and both views checked during live British Isles warfare.
- [ ] Restore fuller organic population rendering; add lasting missile depopulation, safe refugee flight, lethal unit damage and verify live play.
- [x] Make population density a classic blue-to-red heatmap with transparent uninhabited land and a matching legend.
- [x] Balance colonial territories independently of capital pull, add resolution-scaled demographic hubs/local roads and rural texture, and improve heatmap midtones; verified India/Britain balance, conserved totals, unchanged city battles, and live world/phone heatmaps.
- [x] Add menu Multiplayer, private 2–4 player lobbies, country selection and host-authoritative online play; two-player selection, start, synchronized dates/names and guest order effects verified.
- [x] Add RAF multiplayer camera rendering, sequence-checked grid deltas, host-matched terrain/names and player map tags; 10 targeted tests pass and two-player country selection/start/chat were observed. Full sustained-play FPS verification remains unconfirmed because browser checks stalled.
- [x] Move multiplayer simulation/compression and guest decoding off the drawing thread, share encoded nested-grid updates, remove periodic full maps, throttle HUD/labels and suspend hidden solo drawing; 11 tests pass, live two-player start/orders/names/pan/zoom verified with no page errors, about 56 FPS averaged over 8 seconds (not a sustained 60 FPS guarantee).
- [x] Use Tokens combat in multiplayer and add a copyable room code; 12 targeted tests pass and a live two-player start/copy check completed without page errors.
- [ ] Match multiplayer zoom, touch navigation, Tokens controls and diplomacy to normal play; preserve country-scoped orders and verify a two-player match and phone layout.
- [x] Add a dedicated training map, action-aware tutorial, and searchable complete guide covering court, command, wandering raiders, settings, multiplayer and continuation; 47 targeted tests pass; country selection, court, guide search and retained progress verified live on desktop/phone.
- [x] Replace Information with Guide; add paused settings, bottom-bar, reserve, alliance, capitulation and puppet-ring lessons; 13 focused tests pass and phone settings walkthrough verified through finish/resume.

- [x] Replace multiplayer room strip with game-style HUD, country dialogs, compact controls and optional chat; live two-player phone country/chat/construction/menu checks passed without page errors, plus 12 multiplayer tests.
- [x] Online matches use the main game screen with a multiplayer button (players, chat, invite, leave), host game settings in the lobby, and automatic host handover.

- [ ] Fix and verify multiplayer offensives and own-country Court & Command (panel and map orders).
- [x] Stop solo-worker memory churn and reduce division pathfinding and far-zoom drawing costs; 73 targeted tests and live WW2 map/clock verification pass.
- [x] Reduce multiplayer duplicate snapshot work and pace broadcasts; 18 focused tests pass for timing, orders, synchronization and recovery. Sustained late-game performance remains unmeasured; direct live-worker check could not load workers in the preview.
- [x] Reduce repeated unit logistics searches and send sparse object-array updates; 66 focused tests pass, including over 50% smaller routed-army movement packets, multiplayer recovery and unchanged simulation outcomes. Live game advanced to day 39 without page errors; sustained late-game multiplayer speed remains unmeasured.
- [x] Reduce late-game cleanup work, losslessly pack long grid runs before multiplayer gzip, and recycle bounded overlay scratch buffers; 94 focused tests pass and phone play advanced to day 90 without errors. A synthetic 400,000-cell territorial grid encoded in 1.44ms versus 11.53ms before (438 versus 1,573 bytes); sustained late-game two-player performance and zero lag remain unconfirmed. Combat/unit rules and network pacing are unchanged.
- [x] Move multiplayer lobby map name calculation into the background worker (match play already used it); build passes, live two-player check not run. Division merging and shared army routes were not added because they would change combat rules.
- [x] Add a 5,000,000-troop nuke with a 10x blast, unclaimed conventional-radius core, larger explosion, solo/online controls and focused tests.
- [x] Smooth multiplayer divisions and transports with confirmed browser-time waypoint playback; 82 tests pass, build OK, live two-player war and advancing clocks verified without page errors.
- [x] Fix silent nuclear target rejection, available-troop checks and stuck aiming; retain nuclear explosions over water. 119 missile/multiplayer tests pass; funded solo land/water explosions and visible invalid-target feedback verified, build OK.
- [x] Add scored peace conferences, enforce peace terms and verify settlement; 162 focused tests pass, desktop reparations/demilitarization and phone subjugation verified live.
- [x] Clear all prior wars and alliances when a country becomes a puppet; live Scotland subjugation left only its new overlord link and no old wars.
- [x] Restore beachheads exclusively for dot-boat arrivals and retain direct division crossings; focused tests pass and a live phone-sized Ireland invasion created a seven-cell beachhead and supply base without page errors.

- [x] Streamline per-tick population neighbour work, reuse exact tick-local token fronts, and remove unused normal-play debug supply scans; 123 focused tests pass.
- [x] Add bounded session timelapse with territory, units, dates, losses, events and playback controls; live 4x British Isles war, playback, scrub, rewind and resume verified on phone. Sustained real-phone frame rates remain unmeasured; replay is session-local and solo-only.
- [x] Reduce late-game colour checks, timelapse allocation bursts, repeated Tokens map scans and defeated-country diplomacy; 121 focused tests pass, build OK, live 8x Chaos advanced into May 2028 with wars/alliances and no page errors. Sustained device FPS remains unmeasured; existing country-wide AI division caps retained.
- [x] Add tab-scoped Tools unlock, Minecraft-style slash console with completion/history, menu quick actions and command guide; support solo and synchronized multiplayer; verify focused tests and live unlock/play.

- [x] Fix chat command dispatch/replies, underscore country identifiers, and console slash handling; 33 focused tests pass.
- [ ] Verify chat commands in a live multiplayer match (blocked: temporary test-player sign-in declined).
- [x] Add the 20 proposed Tools commands, free unrestricted nuclear targeting, and numbered missile launches (1–1000); 218 tests pass, build OK, and freeze/20 missiles/nuke verified in the live phone-sized solo console.
- [ ] Add buffer, partition, reunify, neutralize/unclaim and truce commands, document them in the Tools guide, and verify focused tests and live commands.
- [x] Add dollar treasuries in every combat mode, Arms/Fuel/Steel production and wartime use, shortage penalties, construction costs, dynamic market prices, direct country sales, AI trading and synchronized online orders; 83 focused tests and live market purchase/direct sale verified.
- [x] Implement 50 useful era-adapted equipment items, rotating country offers, stockpiles and sales, wartime trade blocking, rare Void Nuke with cash/reserve payments and permanent impact; 170 focused tests and live desktop/phone buying, equipment use and sales verified. Live multiplayer session not exercised.
- [x] Restore solo Flow default, faster Tokens battles, adequate AI counters per front, and supply-recovery/shore progress; 174 focused tests pass and live player startup/advancing dates verified without errors; sustained late-game speed remains unmeasured.
- [x] Tokens: shorter recovery (back in ~10 days, not 60) and a daily route-search budget to stop late-game day stalls; tests pass, long-game smoothness unmeasured.
- [x] Fix freezing: complete solo days without multi-frame partial state and retain elapsed-time backlog; real England–Scotland war advanced 100 days over ten seconds without page errors, about 55 FPS in the desktop browser check.
- [x] Bound multiplayer catch-up to two-day turns and a four-day queue; delayed-beat, immediate-order and synchronization regressions pass. Live two-player check remains blocked by previously declined test-player sign-in.
- [x] Reduce replay allocation bursts with retired-grid reuse, once-per-frame capture and forty-day spacing on large wartime grids; cap scar recovery at eighty entries per pass without removing population or replay features.
- [x] Add in-cell combat readiness with reduced-motion safeguards; confirmed waypoint playback retained. Desktop/phone-sized late-war play, calendar, pause and replay verified; extreme 8x catch-up still ran around 20–22 FPS, not a universal no-stutter guarantee.
- [x] Repair two existing regression tests: conventional craters expire at the current 200-tick setting; expedition tests observe arrival before later combat can end the offensive.

- [x] Walk mode: remove fog, add capped near/mid/far building and tree detail with extended terrain, a travel minimap and grouped tools sidebar; focused tests and desktop/phone rendering plus travel/flight/zoom/exit verified. Real-device frame rates remain unmeasured.

- [x] Repair walk terrain/water clipping and stabilize distance scenery: shared-vertex terrain, land-masked water, mesh-matched foundations, stable city/lot coordinates and 30 m LOD hysteresis; 13 tests pass and desktop/phone terrain, coastal city, flight and travel render without page or request errors. Real-device smoothness remains unmeasured.
- [x] Stabilize walk water with a fixed depth-biased sea, remove shoreline shader holes and extend terrain beyond the camera with extreme-horizon blending; 14 focused tests pass and coastal flight/movement renders on desktop/phone without page or request errors. Device-specific flicker remains unverified.

- [x] Extend Walk buildings/trees to 7 km with 1.2 km near detail, 3.5 km intermediate detail and 4000 building instances; 17 focused tests and desktop/phone coastal-city rendering pass without page/request errors. Real-device smoothness remains unmeasured.
- [x] Upgrade walk architecture, vegetation, terrain/fields, civilian activity, flags, live armies/fronts and opt-in sound with free CC0 assets; 27 focused tests pass, London desktop/phone walking, live dates, movement, garrison state, sounds toggle and return verified without errors. Models are stylized, not photoreal; real-device sound/feel/FPS and live online walking remain unverified.

- [x] Walk: reduce and scatter foliage; connect roads and add roadside homes/residents.
- [x] Walk: refine civilians, soldiers and encampments; show silos, SAMs, launches and nuclear impacts (28 focused tests pass; effect scene tests cover nuclear distinctions and cleanup).
- [x] Walk: verify live ticks, tests, and desktop/phone scenes (real Modern Europe roads/homes, capital, flight and exit checked; nuclear visual sequence not exercised in a live match; device frame rate unmeasured).
- [x] Give Tokens divisions crisp flag-backed tactical counters with visible infantry/armour symbols, real troop strengths and readiness; share smooth confirmed-route playback with reinforcement columns (65 focused tests and live battlefield/calendar verified).

- [x] Walk: ground trees, hide troops, show distant airborne missiles and live border walls with road gates; 11 focused tests and scene loading pass. Detailed visual placement and real-device performance remain unverified.
- [x] Fix globe troop/missile visibility, CORS-safe flag textures and expensive texture uploads; 28 focused tests pass and a phone-sized live Tokens globe shows counters and a mid-flight missile without page or console errors. Real-device GPU frame rates remain unmeasured.
- [x] Restore historical globe flags with direct CORS-enabled Wikimedia addresses and immediate repainting after image loads; 24 focused tests pass and the phone-sized 1939 globe renders flags without browser errors.
- [x] Map Studio geography: editable biomes, elevation, rivers/fords, bridges and climate presets, persisted and playable.
- [x] Map Studio military: secondary cities, stacked forts, missile silos and SAM sites, persisted and playable.
- [x] Map Studio 3D: orbit/zoom globe with shared painting/placement tools; 104 focused/regression tests and desktop/phone touch editing, save and Play verified. Real-device GPU frame rate remains unmeasured.

- [x] Add banks costing 20,000 coins with +500 coins each economy tick, solo and online; two live purchases and a +1,000 one-day payout verified, with online validation/snapshot tests.
- [x] Correct globe raster positioning, capital focus and picking; close both poles with complete spherical geometry and ice textures; phone/desktop views verified.
- [x] Cache missile artwork, instance textured globe missiles, cache static arcs and bound trail uploads; live launch and 93 focused tests pass, preview build OK. Real-device frame rates and live multiplayer bank purchases remain unmeasured.
- [x] Reduce shared tactical drawing and worker allocation costs: cached counter faces, conservative effect culling, reused guard batches/scan grids and weakly cached snapshot views; 93 tests pass, build OK, live solo expansion and phone-sized England–Scotland war/counters verified without page errors. Checks measured about 55 FPS in solo expansion and 47 FPS in the phone-sized war, not locked 60 FPS. Full solo simulation offload and live two-player performance remain unverified; live multiplayer testing still needs the previously declined test-player sign-in.
- [x] Add a solo and host-controlled multiplayer globe-view toggle and remove the globe's floating Flat map button; 27 focused tests and live solo globe/menu-return checks pass.
- [x] Fix chunky multiplayer movement with an adaptive confirmed-waypoint buffer, full-frame-rate online unit drawing and coalesced GPU territory uploads; 31 focused movement/upload/synchronization tests pass. Live two-player smoothness remains unverified because test-player sign-in was previously declined.
- [x] Run ordinary solo ticks and Flow in a background worker, preserving existing controls and synchronous god-mode brushes; 96 focused tests and live worker/calendar/pause checks pass. Real-device frame rates remain variable and no fixed 50 FPS guarantee is claimed.
- [x] Reduce low-end multiplayer freezes by moving garrison rebuilds into the worker, restoring lower-tier overlay caps and detecting constrained hardware; focused tests pass, live low-end match verification pending.
- [x] Keep the solo worker warm across UI orders with suspend/restart messaging and stale-frame rejection; focused tests and live spawn/menu/map-order/pause/calendar checks kept one worker with no page errors.
- [ ] Fix multiplayer nuke/missile spending to use displayed total troops and retain targeting until cancelled; verify regression tests and controls.

## Current Map Studio update
- [x] Land-only river previews and saved rendering.
- [x] Smoothing, island stamps, arena templates, auto-population, transforms and duplication.
- [x] Road painting, era presets, flag palettes and PNG export.
- [x] Focused regression tests and live Studio checks.

## Island shapes and selection
- [x] Adjustable island dimensions, rotation, coastline variation, atoll width and archipelago spacing/count.
- [x] Connected-landmass/marquee selection with duplicate, move, stretch, rotate, flip, apply/cancel and undo.
- [x] 46 regression tests pass; desktop handles, selection/duplicate/rotate/apply/undo/cancel and phone selection/apply verified without page errors. Selection editing uses the flat canvas; island stamps also retain shared globe placement.

## Selection navigation fix
- [x] Replace heavy selection artwork with a cached bitmap.
- [x] Restore desktop and two-finger phone navigation; compact phone controls.
- [x] Verify selection, navigation and 49 regression tests; desktop Space/right/middle pan and phone touch marquee/pinch/pan preserve selections. Physical phone performance is not measured.
