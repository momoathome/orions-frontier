# Implementation plan: first impression of the map

Status: implemented (2026-12-27). All eleven images are in place, the placeholder drawings removed. Belongs to backlog item 3 in the
[design compass](./design-compass.md#backlog) and, for images, replaces slice 6 in the
[world scenery plan](./world-features-plan.md).

## Goal

Whoever opens the map for the first time sees three things at once: my station, what I can mine here, and that there is more out there.
Today they mostly see a dark surface.

## Starting point

Checked in the browser at about 2,560 px width with the test account:

- **Zoom:** `ZOOM_INITIAL = 0.5` applies to every window size. The station is about 50 px wide, a small asteroid 10–15 px. The scanner circle
  fills the height, its inside is almost empty.
- **Contrast:** The background (`0x070b14`), the station and the shaded sides of the asteroids have the same brightness. The edge of the scanner
  circle (opacity 0.16) is hardly visible, and only individual points of the starry sky can be made out.
- **Stars:** A tinted disc with a gradient (`discTexture`). `star.webp` is loaded if it exists; the file never existed.
- **Wrecks:** Nine variants, drawn in `wreck-shape.ts`: freighters and ruins as vector shapes, megastructures as canvas textures. Debris uses
  asteroid images with a violet tint.

## Decisions

| Question                       | Proposal                                                                         |
| ------------------------------ | -------------------------------------------------------------------------------- |
| Fixed or fitting zoom?         | Fitting the window: 700 units around the station are always visible.             |
| Where does contrast come from? | Brighter things, not the background. Space stays dark.                           |
| Star: image or code?           | Code. It is up to 800 units large, an image would become blurry when zooming in. |
| Wrecks: image or code?         | Painted images. Angular ship parts with material never look good when drawn.     |
| Who makes the images?          | You with your image tool, the prompts are below. Claude builds them in.          |
| Is an image still missing?     | Today's drawing stays for exactly this variant.                                  |

On the zoom: `Camera.show` already calculates how much fits into a window. With 700 units this results in zoom 0.9 at 1,270 px map height and
0.57 at 800 px height. So large windows come considerably closer, small ones hardly. From 0.65 ships begin to appear as silhouettes, so on large
windows the view of one's own station shows traffic right away. The scanner edge then lies partly outside; it remains reachable with a few wheel
steps.

On the star: This deviates from the wish for a “real image”. The compass allows both. If the result of slice 3 is not pleasing, an image with
1,024 px is the way out.

## Slice 1: closer start

- `constants.ts`: `START_REACH = 700` replaces `ZOOM_INITIAL`.
- `WorldRenderer.mount`: at the first centering on the station `camera.show(x, y, START_REACH, 0)`. Changing the station keeps the zoom the player
  has chosen.
- The E2E tests `attack`, `onboarding` and `salvage` convert to pixels with the fixed zoom 0.5. They get a shared helper that calculates the zoom
  from the map size.

**Red/Green:** A Vitest for `Camera.show`: `START_REACH` fits into a wide, a tall and a small window and stays within the zoom limits. The three E2E
tests run in the throwaway world of `npm run time-lapse`, not against the local development database, because they create their own accounts.

**Done when** the station is about 90 px wide at 2,560 px and at least one minable asteroid is in the picture without zooming.

## Slice 2: contrast

Only values and existing textures, in this order. A comparison image after every point; whatever brings nothing is thrown out again.

1. **Own station:** soft cyan glow behind it (`glowTexture`). This makes it the brightest calm point in the picture.
2. **Scanned asteroids:** faint glow in the color of their most important resource (`resourceColor`). This lifts the dark side off the background
   and says right away what is there.
3. **Unscanned asteroids:** stay gray and soft so that the difference becomes stronger.
4. **Scanner edge:** opacity from 0.16 to about 0.35, fill unchanged.
5. **Starry sky:** base brightness from 0.12 to about 0.25, a few stars clearly brighter. 400 instead of 140 stars per sector; when zooming out they
   recede behind the asteroids.

The glow reveals nothing new: the client uses only resources that the server sends for scanned asteroids anyway.

**Check:** Before/after at zoom 0.1, 0.5, 0.9 and 2.0 in the browser. Selection frames, route colors and attack rings must stay clearly readable on the
new picture. Measure the frame rate in the largest asteroid field before and after, because every glow is another sprite.

## Slice 3: stars from code

- New file `star-texture.ts`: draws a 384 px canvas texture once per star class from the existing `hash` noise. Surface with grain in two sizes, bright
  core, darker edge, two to three spots.
- Color goes into the texture instead of a tint: the core is almost white, saturated towards the edge. Exactly this is what today's disc lacks.
- Corona: a second image with irregular rays that slowly rotates against the body. It replaces the round gradient. Pulsing and halo stay.
- `discTexture`, `setStarTexture` and `_loadStarTexture` are dropped, as is the request for the missing file at every start.

**Red/Green:** The noise function gets a Vitest: same class, same pixels. Check the appearance in the browser, all five classes at zoom 0.1 and 1.5.
Measured: about 15 ms per class, drawn only when the first star of this class appears on the map.

## Slice 4: images for wrecks and debris

### Building them in

- `map-images.ts` knows the file names. If a file is in the folder, the map uses it by itself, otherwise today's drawing. Nothing has to be changed in
  the code for this.
- An image is loaded only when a wreck of this variant comes into view.
- Glow, warning lights and movement stay code. They are therefore not contained in the images.
- Debris uses `debris.webp` without a violet tint.
- Every drawing whose image exists is deleted afterwards. Once all are there, the `known-limit` comment and the fallback are dropped.

Every image can be built in individually, you do not have to deliver all at once.

### Files

Location: `apps/frontend/src/assets/map/`, WebP with transparency. The 128 px planned so far are not enough, a megastructure is almost 1,000 px wide at
zoom 1.

| Order | File                       | Motif                              | Size     |
| ----- | -------------------------- | ---------------------------------- | -------- |
| 1     | `freighter-container.webp` | broken container freighter         | 256 px   |
| 1     | `freighter-tanker.webp`    | tanker with torn-open tanks        | 256 px   |
| 1     | `freighter-bulk.webp`      | bulk freighter, hull broken        | 256 px   |
| 1     | `debris.webp`              | debris cloud of plates and ribs    | 256 px   |
| 2     | `ruin-ring.webp`           | ring station, two segments missing | 512 px   |
| 2     | `ruin-outpost.webp`        | cross-shaped outpost               | 512 px   |
| 2     | `ruin-habitat.webp`        | spindle habitat                    | 512 px   |
| 3     | `gate-outer.webp`          | Ancient Gate, outer ring           | 1,024 px |
| 3     | `gate-inner.webp`          | Ancient Gate, inner ring           | 1,024 px |
| 3     | `ark.webp`                 | Derelict Ark, long hull            | 1,024 px |
| 3     | `dyson-fragment.webp`      | curved shell piece with panels     | 1,024 px |

Freighters first, because they exist in every starting area. The gate needs two files because the inner ring rotates; both must be centered exactly.

Target for the file size: 256 px up to 30 KB, 512 px up to 80 KB, 1,024 px up to 200 KB.

### Prompts

A proposal, not yet tried with an image tool. It is best to create one freighter first, place it next to station and asteroids and only then the others.

Base, in front of every motif:

> Semi-realistic painted 3D game sprite, seen straight from above, for a dark space strategy map.
> Weathered gunmetal grey hull, crisp silhouette, visible panel lines, soft light from the upper left,
> clear bright rim on the lit edges so it reads on a near-black background. No glow, no lights, no
> stars, no smoke, no text, no ground shadow. Centered, square, transparent background.

Motif:

- **freighter-container:** “Derelict container freighter snapped in two, rows of cargo containers, several drifting loose beside the break.”
- **freighter-tanker:** “Derelict space tanker, four large spherical tanks along a spine, one torn open, bent pipes.”
- **freighter-bulk:** “Derelict bulk freighter, wide open cargo holds, hull cracked across the middle, dead engine block.”
- **debris:** “Loose cloud of spaceship battle debris: torn hull plates, ribs, a broken engine nozzle, no intact ship.”
- **ruin-ring:** “Abandoned ring-shaped space station, two ring segments missing, bent solar wings, dark windows.”
- **ruin-outpost:** “Abandoned cross-shaped space outpost, four arms with modules, one arm broken off and drifting.”
- **ruin-habitat:** “Abandoned spindle-shaped space habitat, long axis with stacked rings, hull plates missing, frame exposed.”
- **gate-outer:** “Colossal ancient alien gate, only the outer ring, broken in two places, heavy segmented metal, empty center, perfectly circular.”
- **gate-inner:** “Colossal ancient alien gate, only the thinner inner ring with angular markings, empty center, perfectly circular.”
- **ark:** “Colossal derelict generation ship, long armored hull, rows of dark habitat domes, a huge breach amidships.”
- **dyson-fragment:** “Colossal curved fragment of a Dyson shell, hexagonal solar panels on a metal frame, torn jagged edges.”

**Check:** Vitest for the mapping of kind and variant to file including the fallback. In the browser find every variant through the admin menu and look at it
at zoom 0.3, 1 and 2, scanned and unscanned.

## Order and completion

`npm run check` after every change; `npm run verify` is not necessary because no game rule changes. No schema, no API change.

## Not in this plan

- Planets, new kinds of wrecks, new asteroid images.
- A new station image.
- Camera move or intro scene at the first login.
- Settings for brightness or starting zoom.
