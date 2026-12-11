# Walk mode: clear views, far skyline, corner minimap, tools sidebar

## What you'll get

- No more haze hiding the land — you can see all the way to the horizon.
- Buildings and cities appear from much farther away: sharp and detailed right in front of you, simple blocky shapes for distant ones.
- A small map in the corner showing where you are and which way you're facing; tap it to go there.
- One sidebar holding every walk tool instead of buttons scattered around the screen.

## 1. Remove the fog

- Delete the fog in the walk scene (`THREE.Fog` in `createRig`, plus `scene.fog`) and keep the sky colour as the background so distance still looks soft without anything being hidden.
- Replace the fog-driven camera limit with a plain view distance that grows as you go higher or faster.
- Add a coarse "far ground" ring so there is real land out to the horizon for distant buildings to sit on, instead of sky under them.

## 2. Buildings from far away, blocky at distance

Pure rules in `src/game/walkWorld.ts` (no 3D code, so they can be tested):

- `buildingTier(dist)` — 0 near, 1 mid, 2 far, with ranges of roughly 200 m, 700 m and 2.2 km.
- Distant tiers sample city lots on a wider stride (every 3rd lot, every 8th lot) and take the tallest building in that block, so a far city becomes a handful of chunky skyline boxes instead of thousands of individual ones.
- `focus()` range grows to cover the far radius, so distant cities still know they are cities.

Rendering in `src/components/WalkWorld.tsx`:

- Three separate instanced building groups (near / mid / far), each with its own cap and shading; the near group keeps today's look.
- The same near/mid/far treatment for trees, so woodland reads as detail up close and as rough green masses at distance.
- The far ground ring rebuilds on the same schedule as the near ground patch, so nothing pops in mid-stride.

## 3. Corner minimap

- A small canvas in the walk overlay using the same country / sea colours as the existing tap-to-land map.
- The map picture is drawn once (the world is paused while you walk); after that only the player dot and facing arrow move, so it costs almost nothing per frame.
- Tapping the minimap travels you there, same rule as the big landing map, which stays available from the sidebar.
- Sits in the bottom-left corner and can be collapsed.

## 4. Tools sidebar

- One collapsible rail on the right holding every walk tool, grouped: Move (walk / run / jump), Fly (climb, descend, land), View (zoom, speed multiplier), Go to (minimap, full landing map), and Back to map.
- Replaces today's scattered top-right buttons and the bottom fly / jump buttons.
- On phones it opens as a slide-over panel so the view stays uncluttered.
- Nothing in the sidebar changes the world — the simulation stays paused while you walk.

## Technical notes

- Files touched: `src/components/WalkWorld.tsx`, `src/game/walkWorld.ts` and its test, plus a small new minimap component.
- No simulation, map-engine or gameplay changes — walk mode stays read-only over game state.
- Instance caps plus wide-stride sampling keep frame cost bounded; far tiers only rebuild when the ground patch rebuilds.

## Verification

- Extend `src/game/walkWorld.test.ts` for the tier ranges and the far-block heights.
- Browser check at desktop and phone size: fog gone, distant skyline visible, minimap dot tracks you, tap-to-travel works, sidebar opens and every button does its job.

## Not doing now

- No new cities or building data, no day/night lighting, no weather.
