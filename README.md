# Wake Splash

**Jet ski and powerboat racing in the browser.** Race round the Water Wars island on real simulated waves,
win prize money, buy faster craft, and tune them in the garage. Built on the Water Wars engine (itself built
on [Tidewater](https://github.com/dgreenheck/tidewater), MIT): the same ocean, sky, island, wake and spray.

## Play

Double-click **`Play Wake Splash.bat`**, or run:

```sh
npm install
npm run dev      # then open http://127.0.0.1:5189
```

You need a browser with WebGPU (recent Chrome or Edge, Safari 26+). The first load compiles the shaders and
can take a minute; later visits are faster.

## Controls

| Key | Gamepad | Action |
|---|---|---|
| W / ↑ | RT | Throttle |
| S / ↓ | LT | Brake, reverse |
| A D / ← → | Left stick | Steer |
| Shift / Space | A | Nitrous |
| Q / E | LB / RB | Trim the bow down / up |
| C | Y | Camera (chase, far chase, bow, rider) |
| B (hold) | Right stick click | Look back |
| R | X | Back on the course (free ride: nearest deep water) |
| Esc | Start | Pause |
| Mouse | | Look around (click the water to capture the mouse) |

Trim down for the launch and the corners, up on the straights. A jet ski only steers while its pump is
pushing water: stay on the throttle through a turn.

## The game

- **Career** (`src/race/Career.js`, `Events.js`): 125 races in six classes (Rec Ski, Pro Ski, Sport Boat,
  Offshore, Unlimited, Classic), spread over eight regions on a map of the island: Harbour Bay, East Point,
  the South Coast, the West Cliffs, the East Coast, Blue Water, the North Shore and the Island itself. Entry
  is free: race and take home the prize (purses were raised by 75% in v1.6). Finishing well earns reputation, which opens the far regions and the
  harder events and moves you up the ranks: Rookie, Amateur, Club Racer, Semi-Pro, Pro, Elite, Champion,
  Legend. Pass between every pair of buoys (red to your left, yellow to your right): a missed gate costs three
  seconds.
- **Championships:** ten seasons of three to five rounds against the same named field, points every round
  (25-18-15-12-10-8-6-4-2-1), a purse, reputation and a trophy for the top three.
- **Endurance:** 24 long races with fuel and engine wear. Burn depends on throttle (nitrous drinks it), the
  engine loses power as it wears, and a tank holds just enough to finish with the planned number of stops.
  Stop at the yellow pit pontoon (within 14 m, under 9 mph) to refuel and repair; gates missed lining up for
  the pit lane are not penalised. The AI plan their own stops.
- **Sponsors:** seven contracts in tiers (each needs more reputation), one at a time: a signing fee, bonuses
  for their goals every race (wins, podiums, clean races, endurance finishes, lap records) and a bigger bonus
  for hitting their target before the contract runs out. Some only back jet skis, or only boats. Each has a
  **home zone** round one region: riding there (free ride or racing, above 8 mph, in a craft they back) pays
  by the kilometre, with a bonus every 5 km and a one-off bonus for each of their top speeds hit there. Their
  colours go on your hull and their badge on the HUD, with the way to their zone. Switch to another sponsor
  from the Sponsors screen (the old contract ends, the new one pays its signing fee).
- **Side jobs** (`src/race/Deliveries.js`, optional): nine docks round the island, each with three
  delivery offers. Pull up slowly at a blue beam in free ride and press 1 / 2 / 3 (or take a job from the
  Side Jobs screen), then follow the green beam. Faster pays up to +50%, late pays less, urgent cargo has a
  tight clock, and fragile cargo pays for the shape it arrives in (hard landings and knocks cost it). Big
  loads need a craft with more cargo slots. Nothing in the career depends on them.
- **Race formats:** circuit races, point-to-point sprints, drag races, time trials against gold / silver /
  bronze times, elimination (last place out every lap) and one-on-one duels against a named rival. Many
  events run a course in reverse, in a different sea state or at a different time of day.
- **Courses** (`src/race/Tracks.js`): 17 layouts round the island, from the tight Harbour Hairpins and
  Smugglers' Reef to the Northwest Passage, Cape Breaker, the North Shore Circuit, the 4.8 km Island Grand
  Prix, three open-water sprints and the Harbour Drag Strip.
- **Dealership:** 20 craft, from a $9,500 rec ski to a $2.35M offshore super cat, each with a toughness
  (how much a knock hurts fragile cargo) and cargo slots. Preview any craft in the
  water and take it for a free test ride before you buy.
- **Garage:** six upgrade lines per craft (engine, turbo, propulsion, hull & handling, steering, nitrous), and a
  paint shop (four colours, eight graphics styles including offshore pinstripes and shards, gloss / metal flake /
  satin, your race number).
- **Wakes and spray:** your craft drives the full wave simulation; every other craft (the AI, online racers)
  leaves a Kelvin wake and a foam trail in the water shader (`src/ocean/TrailWakes.js`). Hulls throw chine
  sheets, carve spray off the outside chine in hard turns, rooster tails that stand up with the throttle, and
  streaking drops when they slam into a wave or land (`src/race/CraftFX.js`).
- **Online races** (`src/race/Net.js`, `worker/src/room.js`): race up to seven other players. A quick race
  joins an open room of your craft's class (or opens one), a private room is joined by its five-letter code,
  and open rooms are listed to join. The host picks the course, laps and direction and starts once everyone
  is ready; the lights go out on the server's clock on every screen at once. Each game drives its own craft
  and sends where it is eight times a second; the others' craft are shown a moment in the past, blended
  between reports, and pass through each other (no ramming by lag). Prize money by place and field size;
  no reputation or rating (those stay the career's).
- **Free ride:** take any craft you own anywhere on the water. **Tab** (or a gamepad's Back) brings up the
  home menu over the water without leaving your spot; back on the water puts you where you were.
- **Career stats:** a skill rating (it rises when you beat strong fields), results by class, lap records and
  recent races. The career saves in the browser after every race, with a backup copy; Settings can copy
  it as a save code to carry it to another browser or device.
- **Your name and the online leaderboard:** a new career starts by asking for a racer name (2 to 16
  letters, numbers, spaces and . _ ' -) and joins the board with it straight away; your rating, reputation,
  race stats, career earnings, distance on the water, deliveries and best lap on each course post after every
  race. Compare by rating, reputation, earnings, distance or lap times on any course (earnings and distance
  list everyone, rating and reputation those who have raced). Leave the board from the Leaderboard screen. Your entry
  belongs to your career (an id and secret kept in the save), so it moves with a save code. The numbers are
  the browser's own word (checked for sense, not proven), and leaving the board stops posting.
- **Engine sound** (`src/race/EngineSound.js`): seven engine families, each recorded engines played as
  overlapping grains under synthesised layers (firing pulses, a distorted exhaust growl, the jet pump,
  supercharger or gear whine), driven by rpm, load, airtime and the rev limiter. Bolt on a turbo in the garage
  and you hear it spool and whistle, and the blow-off valve when you lift.

### The craft

| Craft | Class | Power | Stock top speed | Engine sound |
|---|---|---|---|---|
| Kestrel Sea Sprite 90 | Rec Ski | 90 hp jet | 50 mph | small two-stroke |
| Kestrel Fury SX-R 160 (stand-up) | Pro Ski | 160 hp jet | 62 mph | big-bore two-stroke |
| Aquila Riptide 230 SC | Pro Ski | 230 hp jet | 67 mph | supercharged four-stroke |
| Aquila Hydra RXP-325 | Pro Ski | 325 hp jet | 72 mph | supercharged four-stroke |
| Stratos Bass Bullet 21 | Sport Boat | 250 hp outboard | 76 mph | V6 outboard |
| Halyard Interceptor 9 RIB | Sport Boat | 2 x 300 hp outboards | 72 mph | outboards |
| Bluefin 34 CC | Sport Boat | 3 x 350 hp outboards | 70 mph | outboards |
| WaveCutter 38 (from Water Wars) | Sport Boat | 760 hp sterndrive | 82 mph | V8 |
| Lombardi Mistral 43 Dayboat | Sport Boat | 2 x 600 hp outboards | 64 mph | outboards |
| Cigarra Apex 39 Offshore | Offshore | 2 x 1,100 hp sterndrives | 108 mph | V8s |
| Hot Rod Marine Red Devil 20 Flatty | Offshore | 900 hp blown big-block, surface prop | 116 mph | V8 |
| Southern Jet Goldline Jet Sprint | Offshore | 1,100 hp twin-turbo V8, jet | 102 mph | V8 |
| Velo Blade F1 Tunnel | Offshore | 425 hp race outboard | 124 mph | race outboard |
| Bluefin Bluewater 46 HT | Offshore | 5 x 450 hp outboards | 88 mph | outboards |
| Marauder Twin Fang 42 Cat | Offshore | 2 x 1,350 hp surface drives | 138 mph | V8s |
| Tempesta Vortex 40 Six | Unlimited | 6 x 400 hp outboards | 136 mph | outboards |
| Marauder Stiletto 52 Super Cat | Unlimited | 2 x 1,700 hp surface drives | 176 mph | V8s |
| Marauder Stiletto 60 Hyper Cat | Unlimited | 2 x 2,300 hp blown engines, surface drives | 190 mph | V8s |
| Hot Rod Marine Inferno TF Fuel Hydro | Unlimited | 7,000 hp blown nitro hemi, surface prop | 212 mph | V8 |
| Hydrodyne Sabre U-1 Turbine | Unlimited | 3,400 hp gas turbine, surface prop | 198 mph | turbine |
| Old Faithful (Water Wars' lobster boat) | Classic | 480 hp diesel | 34 mph | diesel |
| Sportfisher 44 (from Water Wars) | Classic | 1,800 hp diesels | 46 mph | diesels |
| Lombardi Aurelia 28 Runabout | Classic | 860 hp twin V8 inboards | 52 mph | V8s |

The makers are fictional. The new craft are procedural models (`src/race/craft/`): each hull is drawn from
parametric lines (`CraftLines.js`) that also give its buoyancy, its wake footprint and its spray contacts.
The v1.6 boats (`MoreBoats.js`) are a RIB with an inflatable collar and radar arch, a centre console with a
T-top and triple outboards, an F1 tunnel boat with a safety cell, and a varnished mahogany runabout drawn from
the reference renderings supplied for it (planked deck, burl topsides, chrome, red and cream leather). Every
boat now carries navigation lights (`Fittings.js`), darkens at the waterline where its hull is wet, and wears
your sponsor's colours.
The v1.8 boats (`SuperBoats.js`) took the Thunderbolt hydroplane's place (a save that owned it gets the super
cat, paint and parts kept): a six-outboard stepped V-bottom with a wrap-round screen, a canopy super cat with its
cockpit sunk into the deck, a five-outboard hardtop centre console with foam deck pads and underwater lights, a
T-top dayboat in matt olive, a blown flat-bottom drag boat with chrome zoomies, and a jet sprint boat in a gold
roll cage.
The v1.9 end-game boats (`HyperBoats.js`, drawn from race photographs) are the most expensive in the game: an
unlimited turbine hydroplane (sponsons and wing deck, a capsule under a glass canopy, the horse-collar intake, a
high wing on twin fins), a top-fuel drag hydro (capsule cockpit, the blown motor in the open with sixteen
zoomies, a wing on struts) and a 60 ft hyper cat with its blown engines on show under glass bubble hatches.
They wear the HD paint layer (`CraftMaterial.js`, tuned per craft by `hd` in `Vehicles.js`): engraved panel
seams and fasteners, paint worn through on sharp edges, grime streaks along the waterline, a pearl shift and
contact shading. Their shapes are tunable through `LOOK` in `HyperBoats.js` (or `look` on a vehicle).

## How it works

| Area | Files |
|---|---|
| Craft physics: buoyancy on the GPU wave field, planing lift, calibrated drag, thrust vectored at the stern, throttle- and speed-based steering, keel drag, trim, airtime | `src/race/CraftController.js` |
| How tightly each craft turns (shared by the player, the AI and the time-trial targets) | `src/race/Turning.js` |
| Craft models, riders, livery shader | `src/race/craft/` |
| Vehicles, upgrades, career events | `src/race/Vehicles.js`, `Upgrades.js`, `Events.js` |
| Regions, championships, sponsors and their home zones | `src/race/Career.js`, `SponsorRide.js` |
| Delivery side jobs: docks, cargo, pay | `src/race/Deliveries.js` |
| Courses, buoys, AI | `src/race/Course.js`, `CourseView.js`, `Tracks.js`, `AIRacer.js` |
| Race flow, camera, HUD, menus, audio, save | `src/race/RaceGame.js`, `RaceCamera.js`, `RaceHUD.js`, `RaceMenu.js`, `RaceAudio.js`, `RaceState.js` |
| Engine voices (granular recordings + synth layers, turbo, blow-off) | `src/race/EngineSound.js`; the loops are rebuilt by `tools/audio/build-engine.mjs` |
| Online leaderboard: the client, and the Cloudflare Worker + D1 database | `src/race/Leaderboard.js`, `worker/` |
| Online races: the client (rooms, clock, sending and showing positions) and the race rooms (Durable Objects) | `src/race/Net.js`, `worker/src/room.js`, `worker/src/room-core.js`; a test racer: `tools/race/netbot.mjs` |
| The world (ocean, sky, island, wake, spray, post) | everything else, from Water Wars |

Tests (no GPU): `npm test` builds every craft, runs flat-water trials of each one's physics (top speed, 0–30
and 0–60, cornering g), checks every course's water depth, plays saved seasons and sponsor contracts, and
runs the AI through endurance races to check their fuel and pit stops. `tools/race/tracks.mjs out.png` draws the
courses on the island's depth map. `?lab` in the URL lines every craft up off the pier for inspection.

## Deploying to wakesplash.camberdad.com

`npm run build` writes a static site to `dist/` (about 42 MB). It uses relative paths, so it runs from any
folder or subdomain. Upload the contents of `dist/` to any static host, then point the subdomain at it:

- **GitHub Pages** (the included workflow `.github/workflows/deploy.yml` builds and deploys on every push to
  `main`): push this folder to a GitHub repository, enable Pages with "GitHub Actions" as the source, add the
  custom domain `wakesplash.camberdad.com` in the repository's Pages settings, and add a DNS **CNAME** record
  `wakesplash` → `<your-github-username>.github.io`.
- **Cloudflare Pages / Netlify:** build command `npm run build`, output folder `dist`; add the custom domain in
  their dashboard and the CNAME record they give you.
- **Your own web host:** upload `dist/` into the folder the subdomain serves.

Serve `index.html` and `version.json` without long caching (the game checks `version.json` and reloads
itself into a new release); the files in `assets/` are content-hashed and can be cached for ever. Bump the
`version` in `package.json` with each release.

### The leaderboard API (`worker/`)

A Cloudflare Worker with a D1 database, served at `https://wakesplash-api.camberdad.com` (the game's
default; build with `VITE_LEADERBOARD_URL=...` to point it elsewhere). It accepts requests from
`wakesplash.camberdad.com` and localhost. To set it up in another Cloudflare account:

```
cd worker
npx wrangler d1 create wakesplash-leaderboard        # put the database_id in wrangler.toml
npx wrangler d1 execute wakesplash-leaderboard --remote --file=schema.sql
npx wrangler deploy                                  # the custom domain route is in wrangler.toml
```

An existing database from before v1.6 needs the new columns first (then deploy the worker, then the site):

```
npx wrangler d1 execute wakesplash-leaderboard --remote --file=migrations/0002_earnings.sql
```

Online races run in Durable Objects in the same worker (`RaceRoom`, one per room code, and `Lobby`, the
list of open rooms): `POST /v1/mp/quick`, `POST /v1/mp/create`, `GET /v1/mp/rooms`,
`GET /v1/mp/room/<CODE>/info` and the room's WebSocket at `/v1/mp/room/<CODE>`. To try them locally,
`npx wrangler dev --config worker/wrangler.toml` and open the game with `?mpapi=http://127.0.0.1:8787`
(development builds only); `node tools/race/netbot.mjs quick` adds a scripted racer.

Endpoints: `POST /v1/submit`, `GET /v1/top?by=rating|rep|earned|dist`, `GET /v1/laps?track=<track:class>`,
`GET /v1/tracks`, `GET /v1/health`. Only the SHA-256 of each career's secret is stored; submits are
rate-limited to one per 4 s per career and names pass a filter.

## Credits

See [`CREDITS.md`](CREDITS.md) for the Water Wars / Tidewater assets (CC0 audio and photoscans, the whale,
the boat models). The code is under the MIT license (`LICENSE`).
