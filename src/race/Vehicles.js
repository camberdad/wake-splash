// Wake Splash's vehicles: the jet skis and race boats you can buy, race and upgrade.
//
// Physics (CraftController): mass is the craft ready to race (rider / crew and fuel aboard, kg); hp the
// stock engine; topSpeed the stock top speed on flat water (mph) — the drag is calibrated from it, so an
// engine upgrade raises the top speed with the cube root of the power, as on the real thing; launch is
// the static thrust as a fraction of the weight (how hard it leaves the line); propulsion: 'jet' (pump
// with a steerable nozzle: no throttle, little steering), 'outboard' / 'sterndrive' (the drive swings:
// thrust-vectored steering plus the lower unit as a rudder), 'surface' (a surface-piercing prop behind a
// rudder: hydroplanes). steer: the nozzle / drive's swing (rad); turn: lateral g held at top
// speed (g) and yaw rate at low speed (r, rad/s), see Turning.js; grip: how hard the hull carves (lateral
// lift); lean: how far the craft banks into a turn (deg, visual); stability: the righting moment;
// dragTrim: scales the calibrated drag for a hull that runs faster / slower than the calibration predicts.
//
// Visuals: build = the procedural builder (pwc, standup, bass, offshore, cat, hydro; MoreBoats.js: rib,
// console, tunnel, runabout; SuperBoats.js: sixpack, supercat, hardtop, dayboat, flatty, sprint;
// HyperBoats.js: turbine, fuelhydro, megacat) or model = one of
// Water Wars' boats (public/models/boats, fitted as in its BoatCatalog); hull = CraftLines parameters.
//
// hd: the HD detail layer on the paint (CraftMaterial HD_DEFAULTS: seams, fasteners, panel size, wear,
// grime, pearl, shading; the end-game boats), look: overrides of the builder's shape settings (HyperBoats LOOK).
//
// cargo: how many parcel slots the craft has for the delivery side jobs (Deliveries.js: bigger loads pay
// more); tough: how well it shrugs off knocks (fragile cargo takes hard landings / 1 / tough).
//
// Prices are game prices in the spirit of the real ones. Classes decide which events a craft can enter.

export const CLASSES = {
	'pwc-rec': { name: 'Rec Ski', short: 'REC', color: '#5fd3ff', blurb: 'Recreational jet skis: the entry class.' },
	'pwc-pro': { name: 'Pro Ski', short: 'PRO', color: '#ff7a3d', blurb: 'Supercharged performance skis and stand-ups.' },
	sport: { name: 'Sport Boat', short: 'SPORT', color: '#9cff6b', blurb: 'Bass boats and bowriders with big outboards.' },
	offshore: { name: 'Offshore', short: 'OFFSHORE', color: '#ffd23f', blurb: 'Offshore V-bottoms, cats, flatties and jet sprinters: around 100 mph.' },
	unlimited: { name: 'Unlimited', short: 'UNLTD', color: '#ff3df0', blurb: 'Six-engine V-bottoms, super cats and, at the very top, turbine hydroplanes and fuel hydros. Nothing on water is faster.' },
	classic: { name: 'Classic', short: 'CLASSIC', color: '#d8c7a0', blurb: 'Work boats and cruisers: the old harbour derby.' },
};

export const VEHICLES = {

	// ---------------------------------------------------------------- jet skis
	sprite: {
		name: 'Sea Sprite 90', maker: 'Kestrel', class: 'pwc-rec', type: 'pwc', build: 'pwc', price: 9500,
		blurb: 'A three-seat rec ski: forgiving, frugal and fun. Every champion started on one.',
		mass: 395, hp: 90, topSpeed: 50, launch: 0.62, propulsion: 'jet', steer: 0.42, grip: 1.0, lean: 24, stability: 1.0, turn: { g: 2.1, r: 2.1 },
		hull: { L: 3.05, B: 1.18, sheerY0: 0.34, sheerYm: 0.37, sheerY1: 0.62, keelY: - 0.26, deadrise0: 18, deadrise1: 34, stemY: 0.38, flare: 2.4, sternRound: 0.06, crease: 0.016, chineFrac0: 0.78, chineLip: 0.022 },
		livery: { a: 0xf2f4f5, b: 0x14a3e0, c: 0x0b2d52, d: 0x1a1d22, style: 1, gloss: 1 },
		sound: { kind: 'ski2s', pitch: 0.95, cyl: 2 }, cargo: 1, tough: 0.9, seats: 3,
	},
	fury: {
		name: 'Fury SX-R 160', maker: 'Kestrel', class: 'pwc-pro', type: 'standup', build: 'standup', standUp: true, price: 16500,
		blurb: 'A stand-up race ski. Light, twitchy and brutally agile: you ride it with your whole body.',
		mass: 290, hp: 160, topSpeed: 62, launch: 0.85, propulsion: 'jet', steer: 0.5, grip: 1.25, lean: 30, stability: 1.6, comY: 0.1, turn: { g: 2.6, r: 2.8 },
		hull: { L: 2.62, B: 0.78, tMax: 0.38, transomFrac: 0.92, sheerY0: 0.30, sheerYm: 0.32, sheerY1: 0.52, keelY: - 0.22, deadrise0: 20, deadrise1: 36, stemY: 0.32, chineFrac0: 0.76, bowPow: 2.4, flare: 2.4, sternRound: 0.06, crease: 0.016, chineLip: 0.02 },
		livery: { a: 0x15171a, b: 0x9dff2e, c: 0xf5f5f5, d: 0x15171a, style: 2, gloss: 1 },
		sound: { kind: 'ski2b', pitch: 1.2, cyl: 2 }, cargo: 1, tough: 0.8, seats: 1,
	},
	riptide: {
		name: 'Riptide 230 SC', maker: 'Aquila', class: 'pwc-pro', type: 'pwc', build: 'pwc', price: 19800,
		blurb: 'Supercharged three-cylinder, race-tuned hull. The ski the pros learn on.',
		mass: 440, hp: 230, topSpeed: 67, launch: 0.82, propulsion: 'jet', steer: 0.42, grip: 1.12, lean: 26, stability: 1.0, turn: { g: 2.35, r: 2.3 },
		hull: { L: 3.38, B: 1.24, sheerY0: 0.36, sheerYm: 0.4, sheerY1: 0.66, keelY: - 0.28, deadrise0: 22, deadrise1: 38, flare: 2.4, sternRound: 0.06, crease: 0.016, chineFrac0: 0.78, chineLip: 0.022 },
		livery: { a: 0xd71920, b: 0x111111, c: 0xf2f2f2, d: 0x111214, style: 1, gloss: 1 },
		sound: { kind: 'ski4sc', pitch: 1.05, cyl: 3 }, cargo: 1, tough: 0.9, seats: 3,
	},
	hydra: {
		name: 'Hydra RXP-325', maker: 'Aquila', class: 'pwc-pro', type: 'pwc', build: 'pwc', price: 27500,
		blurb: 'The flagship: 325 supercharged horses, a T3 race hull and launch control. Brutal.',
		mass: 455, hp: 325, topSpeed: 72, launch: 0.95, propulsion: 'jet', steer: 0.44, grip: 1.22, lean: 28, stability: 1.05, turn: { g: 2.5, r: 2.3 },
		hull: { L: 3.42, B: 1.26, sheerY0: 0.35, sheerYm: 0.39, sheerY1: 0.64, keelY: - 0.29, deadrise0: 23, deadrise1: 40, bowPow: 2.4, flare: 2.4, sternRound: 0.06, crease: 0.016, chineFrac0: 0.78, chineLip: 0.022 },
		livery: { a: 0x101216, b: 0xffd400, c: 0xff4a1a, d: 0x0c0d10, style: 3, gloss: 1 },
		sound: { kind: 'ski4sc', pitch: 1.12, cyl: 3 }, cargo: 1, tough: 0.9, seats: 2,
	},

	// ---------------------------------------------------------------- sport boats
	bass: {
		name: 'Bass Bullet 21', maker: 'Stratos Marine', class: 'sport', type: 'boat', build: 'bass', price: 68000,
		blurb: 'A metal-flake bass boat on a 250 hp outboard and a pad hull. Rockets across flat water.',
		mass: 1650, hp: 250, topSpeed: 76, launch: 0.52, propulsion: 'outboard', steer: 0.45, grip: 0.95, lean: 12, stability: 1.1, turn: { g: 1.5, r: 1.25 },
		hull: { L: 6.4, B: 2.36, tMax: 0.5, transomFrac: 0.9, bowPow: 1.8, bowRound: 1.3, sheerY0: 0.42, sheerYm: 0.46, sheerY1: 0.62, keelY: - 0.3, rocker0: 0.55, stemY: 0.36, deadrise0: 20, deadrise1: 34, chineFrac0: 0.86, chineFrac1: 0.6, pad: 0.12, flare: 1.4, strakes: 2 },
		livery: { a: 0xc4142c, b: 0xd9dadc, c: 0x0d0f12, d: 0xd9dadc, style: 1, flake: 0.9, gloss: 1 },
		sound: { kind: 'outboard', pitch: 1.0, cyl: 6 }, cargo: 2, tough: 1.0, crew: 1,
	},
	wavecutter: {
		name: 'WaveCutter 38', maker: 'Water Wars', class: 'sport', type: 'boat', model: 'wavecutter', price: 118000,
		blurb: 'Your WaveCutter bowrider from Water Wars, stripped and tuned for the race course.',
		mass: 3900, hp: 760, topSpeed: 82, launch: 0.42, propulsion: 'sterndrive', steer: 0.38, grip: 0.9, lean: 9, stability: 1.2, turn: { g: 1.3, r: 0.95 },
		fit: { up: 'y', fwd: '-z', length: 11.5, beam: 3.32, draft: 0.61, paint: [ [ 0.07, [ 0.015, 0.025, 0.06 ] ], [ 0.27, [ 0.5, 0.02, 0.02 ] ], [ 99, [ 0.85, 0.85, 0.83 ] ] ], deckColor: [ 0.5, 0.51, 0.5 ], deckMaxY: 1.49 },
		hull: { L: 11.5, B: 3.3, tMax: 0.45, sheerY0: 0.9, sheerYm: 1.0, sheerY1: 1.3, keelY: - 0.55, stemY: 0.9, deadrise0: 22, deadrise1: 40, flare: 1.3 },
		sound: { kind: 'v8', pitch: 0.9, cyl: 8 }, cargo: 4, tough: 1.1, crew: 1,
	},

	// ---------------------------------------------------------------- offshore
	apex: {
		name: 'Apex 39 Offshore', maker: 'Cigarra', class: 'offshore', type: 'boat', build: 'offshore', price: 465000,
		blurb: 'A 39 ft stepped deep-V on twin 1,100 hp sterndrives. Long, narrow and built for big water.',
		mass: 6400, hp: 2200, topSpeed: 108, launch: 0.42, propulsion: 'sterndrive', steer: 0.34, grip: 0.92, lean: 10, stability: 1.25, turn: { g: 1.45, r: 0.8 },
		hull: { L: 11.9, B: 2.6, tMax: 0.42, transomFrac: 0.93, bowPow: 1.6, bowRound: 1.15, sheerY0: 0.85, sheerYm: 0.92, sheerY1: 1.22, keelY: - 0.62, rocker0: 0.45, stemY: 0.98, deadrise0: 24, deadrise1: 44, chineFrac0: 0.82, chineFrac1: 0.5, flare: 1.2, strakes: 3, stepT: [ 0.32, 0.5 ] },
		livery: { a: 0x0d0e10, b: 0xf2f2f2, c: 0x00c2ff, d: 0x0d0e10, style: 1, gloss: 1 },
		sound: { kind: 'v8', pitch: 0.82, cyl: 8 }, cargo: 2, tough: 1.2, crew: 2,
	},
	fang: {
		name: 'Twin Fang 42 Cat', maker: 'Marauder', class: 'offshore', type: 'boat', build: 'cat', price: 880000,
		blurb: 'A 42 ft offshore catamaran under a fighter-jet canopy. Twin 1,350s and an air-entrapment tunnel.',
		mass: 7200, hp: 2700, topSpeed: 138, launch: 0.45, propulsion: 'surface', steer: 0.3, grip: 0.85, lean: 6, stability: 1.4, turn: { g: 1.55, r: 0.7 },
		hull: { L: 12.8, B: 3.3, tMax: 0.45, transomFrac: 0.97, bowPow: 1.5, bowRound: 1.1, sheerY0: 0.8, sheerYm: 0.86, sheerY1: 1.05, keelY: - 0.5, rocker0: 0.5, stemY: 0.7, deadrise0: 16, deadrise1: 30, chineFrac0: 0.95, chineFrac1: 0.7, tunnel: 0.62, flare: 1.15, strakes: 1 },
		livery: { a: 0xf6f6f6, b: 0xff2a1f, c: 0x101010, d: 0x101010, style: 4, gloss: 1 },
		sound: { kind: 'v8', pitch: 0.75, cyl: 8 }, cargo: 2, tough: 1.1, crew: 2,
	},

	// ---------------------------------------------------------------- unlimited (v1.8: in place of the Thunderbolt hydroplane)
	sixpack: {
		name: 'Vortex 40 Six', maker: 'Tempesta', class: 'unlimited', type: 'boat', build: 'sixpack', price: 1350000,
		blurb: 'A 40 ft stepped deep-V on six 400 hp outboards: a wrap-round tinted screen over seats for four, and 2,400 hp at your thumb.',
		mass: 7400, hp: 2400, topSpeed: 136, launch: 0.5, propulsion: 'outboard', steer: 0.36, grip: 0.95, lean: 10, stability: 1.3, turn: { g: 1.55, r: 0.8 },
		hull: { L: 12.2, B: 2.9, tMax: 0.4, transomFrac: 0.97, bowPow: 1.6, bowRound: 1.15, sheerY0: 0.86, sheerYm: 0.92, sheerY1: 1.2, keelY: - 0.6, rocker0: 0.45, stemY: 1.0, deadrise0: 20, deadrise1: 44, chineFrac0: 0.84, chineFrac1: 0.5, flare: 1.3, strakes: 3, stepT: [ 0.3, 0.46 ] },
		livery: { a: 0xb4b8bd, b: 0x111214, c: 0xd71920, d: 0x111214, style: 6, flake: 0.25, gloss: 1 },
		sound: { kind: 'outboard', pitch: 0.78, cyl: 8 }, cargo: 3, tough: 1.25, crew: 2,
	},
	supercat: {
		name: 'Stiletto 52 Super Cat', maker: 'Marauder', class: 'unlimited', type: 'boat', build: 'supercat', price: 2350000,
		blurb: 'A 52 ft offshore super cat: two 1,700 hp engines, an enclosed cockpit under a glass canopy, and 175 mph on a calm day.',
		mass: 10400, hp: 3400, topSpeed: 176, launch: 0.5, propulsion: 'surface', steer: 0.26, grip: 0.84, lean: 5, stability: 1.5, turn: { g: 1.75, r: 0.6 },
		hull: { L: 15.8, B: 3.7, tMax: 0.45, transomFrac: 0.97, bowPow: 1.5, bowRound: 1.1, sheerY0: 0.9, sheerYm: 0.95, sheerY1: 1.1, keelY: - 0.55, rocker0: 0.5, stemY: 0.75, deadrise0: 16, deadrise1: 30, chineFrac0: 0.95, chineFrac1: 0.7, tunnel: 0.8, flare: 1.12, strakes: 1 },
		livery: { a: 0xf4f5f6, b: 0x14a3e0, c: 0x3c4046, d: 0x111214, style: 7, gloss: 1 },
		sound: { kind: 'v8', pitch: 0.7, cyl: 8 }, cargo: 2, tough: 1.15, crew: 2, rooster: 'big',
	},

	// ---------------------------------------------------------------- v1.9: the end-game boats (HyperBoats.js), HD paint
	megacat: {
		name: 'Stiletto 60 Hyper Cat', maker: 'Marauder', class: 'unlimited', type: 'boat', build: 'megacat', price: 3900000,
		blurb: 'A 60 ft offshore hyper cat: twin 2,300 hp blown engines on show under glass bubble hatches, six seats under a wrap-round canopy, and 190 mph.',
		mass: 12600, hp: 4600, topSpeed: 190, launch: 0.52, propulsion: 'surface', steer: 0.26, grip: 0.86, lean: 5, stability: 1.55, turn: { g: 1.8, r: 0.58 },
		hull: { L: 18.2, B: 4.1, tMax: 0.45, transomFrac: 0.97, bowPow: 1.5, bowRound: 1.1, sheerY0: 0.95, sheerYm: 1.0, sheerY1: 1.15, keelY: - 0.58, rocker0: 0.5, stemY: 0.8, deadrise0: 16, deadrise1: 30, chineFrac0: 0.95, chineFrac1: 0.7, tunnel: 0.88, flare: 1.12, strakes: 1 },
		livery: { a: 0x0b1a33, b: 0x14a3e0, c: 0x9fdcff, d: 0x0a0b0d, style: 7, flake: 0.3, gloss: 1 },
		hd: { seams: 0.7, fasteners: 0, panel: 1.8, wear: 0.25, grime: 0.4, pearl: 0.85, shading: 0.6 },
		sound: { kind: 'v8', pitch: 0.66, cyl: 8 }, cargo: 3, tough: 1.2, crew: 2, rooster: 'big',
	},
	fuelhydro: {
		name: 'Inferno TF Fuel Hydro', maker: 'Hot Rod Marine', class: 'unlimited', type: 'boat', build: 'fuelhydro', price: 4200000,
		blurb: 'A top-fuel drag hydro: a blown nitro hemi out in the open, a capsule cockpit, a wing on stilts and 7,000 hp. Murder in a straight line, a handful in the turns.',
		mass: 2250, hp: 7000, topSpeed: 212, launch: 1.1, propulsion: 'surface', steer: 0.2, grip: 0.7, lean: 3, stability: 1.5, turn: { g: 1.5, r: 0.55 },
		hull: { L: 7.8, B: 2.7, tMax: 0.6, transomFrac: 0.6, bowPow: 1.4, bowRound: 1.05, sheerY0: 0.5, sheerYm: 0.54, sheerY1: 0.66, keelY: - 0.16, rocker0: 0.3, stemY: 0.4, deadrise0: 4, deadrise1: 12, chineFrac0: 0.95, chineFrac1: 0.9, tunnel: 0.8, flare: 1.0, strakes: 0 },
		livery: { a: 0x0d0e10, b: 0x2b2e33, c: 0xff3db4, d: 0x0a0a0b, style: 2, flake: 0.15, gloss: 1 },
		hd: { seams: 0.8, fasteners: 0.6, panel: 1.0, wear: 0.5, grime: 0.55, pearl: 0.6, shading: 0.6 },
		sound: { kind: 'v8', pitch: 0.92, cyl: 8 }, cargo: 1, tough: 0.6, crew: 1, rooster: 'big',
	},
	turbine: {
		name: 'Sabre U-1 Turbine', maker: 'Hydrodyne', class: 'unlimited', type: 'boat', build: 'turbine', price: 4800000,
		blurb: 'The crown of the sport: an unlimited hydroplane on a 3,400 hp helicopter turbine, a horse-collar intake behind the canopy and a wing on twin fins. Three points on the water at 200 mph.',
		mass: 3150, hp: 3400, topSpeed: 198, launch: 0.62, propulsion: 'surface', steer: 0.22, grip: 0.82, lean: 4, stability: 1.6, turn: { g: 2.3, r: 0.65 },
		hull: { L: 9.6, B: 4.4, tMax: 0.62, transomFrac: 0.62, bowPow: 1.3, bowRound: 1.05, sheerY0: 0.55, sheerYm: 0.6, sheerY1: 0.75, keelY: - 0.2, rocker0: 0.3, stemY: 0.45, deadrise0: 4, deadrise1: 12, chineFrac0: 0.95, chineFrac1: 0.9, tunnel: 1.5, flare: 1.0, strakes: 0 },
		livery: { a: 0xffd400, b: 0x0050d0, c: 0x16181b, d: 0x16181b, style: 6, gloss: 1 },
		hd: { seams: 1, fasteners: 1, panel: 0.9, wear: 0.35, grime: 0.45, pearl: 0.35, shading: 0.6 },
		sound: { kind: 'turbine', pitch: 1.0 }, cargo: 1, tough: 0.7, crew: 1, rooster: 'big',
	},

	// ---------------------------------------------------------------- v1.8: more offshore and sport boats
	hardtop: {
		name: 'Bluewater 46 HT', maker: 'Bluefin Yachts', class: 'offshore', type: 'boat', build: 'hardtop', price: 720000,
		blurb: 'A 46 ft centre console on five 450 hp outboards: foam-padded decks, a hardtop with radar, underwater lights, and room for the biggest loads.',
		mass: 10200, hp: 2250, topSpeed: 88, launch: 0.42, propulsion: 'outboard', steer: 0.4, grip: 0.9, lean: 9, stability: 1.45, turn: { g: 1.3, r: 0.85 },
		hull: { L: 14.0, B: 3.9, tMax: 0.42, transomFrac: 0.92, bowPow: 1.7, bowRound: 1.2, sheerY0: 1.1, sheerYm: 1.2, sheerY1: 1.7, keelY: - 0.7, rocker0: 0.5, stemY: 1.25, deadrise0: 24, deadrise1: 46, chineFrac0: 0.86, chineFrac1: 0.55, flare: 1.45, strakes: 3 },
		livery: { a: 0x9a9fa6, b: 0xff5a1a, c: 0x16181b, d: 0x2a2c2f, style: 3, gloss: 1 },
		sound: { kind: 'outboard', pitch: 0.76, cyl: 8 }, cargo: 7, tough: 1.45, crew: 1,
	},
	flatty: {
		name: 'Red Devil 20 Flatty', maker: 'Hot Rod Marine', class: 'offshore', type: 'boat', build: 'flatty', price: 165000,
		blurb: 'A blown big-block on a 20 ft flat bottom: 900 hp, chrome zoomies, no keel to speak of and a rooster tail you can see from shore. It slides.',
		mass: 1250, hp: 900, topSpeed: 116, launch: 0.85, propulsion: 'surface', steer: 0.3, grip: 0.68, lean: 4, stability: 1.1, turn: { g: 1.35, r: 1.05 },
		hull: { L: 6.2, B: 2.15, tMax: 0.45, transomFrac: 0.9, bowPow: 1.7, bowRound: 1.15, sheerY0: 0.42, sheerYm: 0.46, sheerY1: 0.6, keelY: - 0.14, rocker0: 0.55, stemY: 0.42, deadrise0: 3, deadrise1: 16, chineFrac0: 0.95, chineFrac1: 0.75, chineLip: 0.015, flare: 1.15, strakes: 0 },
		livery: { a: 0xc4142c, b: 0xf4f5f6, c: 0x111214, d: 0x111214, style: 0, flake: 0.9, gloss: 1 },
		sound: { kind: 'v8', pitch: 1.05, cyl: 8 }, cargo: 1, tough: 0.8, crew: 1, rooster: 'big',
	},
	sprint: {
		name: 'Goldline Jet Sprint', maker: 'Southern Jet', class: 'offshore', type: 'boat', build: 'sprint', price: 230000,
		blurb: 'A jet sprint boat: a twin-turbo V8 and a jet unit in a welded aluminium hull, two buckets in a roll cage, and turns that pull 4 g.',
		mass: 1150, hp: 1100, topSpeed: 102, launch: 1.0, propulsion: 'jet', steer: 0.5, grip: 1.35, lean: 14, stability: 1.25, turn: { g: 3.4, r: 2.2 },
		hull: { L: 4.7, B: 2.05, tMax: 0.5, transomFrac: 0.96, bowPow: 2.8, bowRound: 1.7, sheerY0: 0.66, sheerYm: 0.7, sheerY1: 0.78, keelY: - 0.3, rocker0: 0.55, stemY: 0.62, deadrise0: 16, deadrise1: 30, chineFrac0: 0.86, chineFrac1: 0.65, flare: 1.2, strakes: 1 },
		livery: { a: 0xe6b83c, b: 0x7cf05a, c: 0x111214, d: 0x16181b, style: 0, flake: 0.3, gloss: 1 },
		sound: { kind: 'v8', pitch: 1.15, cyl: 8 }, cargo: 1, tough: 1.15, crew: 2,
	},
	dayboat: {
		name: 'Mistral 43 Dayboat', maker: 'Lombardi', class: 'sport', type: 'boat', build: 'dayboat', price: 295000,
		blurb: 'A 43 ft dayboat: a plumb bow, a low flat sheer in matt olive, a T-top on sculpted legs and twin 600s. Quick, dry and very Riviera.',
		mass: 7600, hp: 1200, topSpeed: 64, launch: 0.4, propulsion: 'outboard', steer: 0.42, grip: 0.9, lean: 9, stability: 1.4, turn: { g: 1.25, r: 0.9 },
		hull: { L: 13.1, B: 3.7, tMax: 0.48, transomFrac: 0.95, bowPow: 3.0, bowRound: 1.4, sheerY0: 0.95, sheerYm: 1.0, sheerY1: 1.18, keelY: - 0.62, rocker0: 0.62, rockerPow: 2.6, stemY: 1.12, deadrise0: 22, deadrise1: 44, chineFrac0: 0.88, chineFrac1: 0.6, flare: 1.1, strakes: 2 },
		livery: { a: 0x5c5f4c, b: 0xff8a00, c: 0x16181b, d: 0x16181b, style: 0, gloss: 0.35 },
		sound: { kind: 'outboard', pitch: 0.72, cyl: 8 }, cargo: 5, tough: 1.3, crew: 1,
	},

	// ---------------------------------------------------------------- classic (Water Wars boats)
	lobster: {
		name: 'Old Faithful', maker: 'Downeast', class: 'classic', type: 'boat', model: 'lobster', price: 32000,
		blurb: 'The Water Wars lobster boat, with a big-block diesel. Lobster boat racing is a real Downeast tradition.',
		mass: 3400, hp: 480, topSpeed: 34, launch: 0.38, propulsion: 'shaft', steer: 0.6, grip: 0.8, lean: 6, stability: 1.3, turn: { g: 0.7, r: 0.65 },
		hull: { L: 8.2, B: 3.0, tMax: 0.45, transomFrac: 0.85, bowPow: 1.6, sheerY0: 0.75, sheerYm: 0.85, sheerY1: 1.35, keelY: - 0.75, rocker0: 0.55, stemY: 0.6, deadrise0: 12, deadrise1: 30, flare: 1.5, strakes: 0 },
		sound: { kind: 'diesel', pitch: 0.7, cyl: 6 }, cargo: 6, tough: 1.5, crew: 1,
	},
	sportfisher: {
		name: 'Sportfisher 44', maker: 'Water Wars', class: 'classic', type: 'boat', model: 'sportfisher', price: 175000,
		blurb: 'The flybridge sport-fishing yacht from Water Wars. Heavy, fast for her size, and a handful in a turn.',
		mass: 12000, hp: 1800, topSpeed: 46, launch: 0.3, propulsion: 'shaft', steer: 0.55, grip: 0.75, lean: 5, stability: 1.6, turn: { g: 0.62, r: 0.5 },
		fit: { up: 'y', fwd: 'x', length: 13.5, beam: 4.4, draft: 1.2, cut: [ { min: [ - 1.3, 0.15, - 3.62 ], max: [ 1.3, 2.2, - 3.46 ], dark: true } ] },
		hull: { L: 13.5, B: 4.4, tMax: 0.45, sheerY0: 1.2, sheerYm: 1.4, sheerY1: 2.0, keelY: - 1.1, stemY: 1.2, deadrise0: 16, deadrise1: 36 },
		sound: { kind: 'diesel', pitch: 0.6, cyl: 8 }, cargo: 5, tough: 1.4, crew: 1,
	},
	// ---------------------------------------------------------------- v1.6: four new boats
	interceptor: {
		name: 'Interceptor 9 RIB', maker: 'Halyard', class: 'sport', type: 'boat', build: 'rib', price: 92000,
		blurb: 'A 30 ft rigid inflatable on twin 300s: a deep-V that shrugs off chop and knocks, with room for real cargo.',
		dragTrim: 1.38, mass: 2600, hp: 600, topSpeed: 72, launch: 0.5, propulsion: 'outboard', steer: 0.45, grip: 1.0, lean: 11, stability: 1.3, turn: { g: 1.45, r: 1.15 },
		hull: { L: 9.0, B: 2.5, tMax: 0.45, transomFrac: 0.92, bowPow: 1.7, bowRound: 1.2, sheerY0: 0.62, sheerYm: 0.66, sheerY1: 0.95, keelY: - 0.5, rocker0: 0.5, stemY: 0.7, deadrise0: 24, deadrise1: 42, chineFrac0: 0.84, chineFrac1: 0.55, flare: 1.15, strakes: 2 },
		livery: { a: 0x2b2f33, b: 0xff8a00, c: 0xf4f5f6, d: 0x16181b, style: 2, gloss: 0.6 },
		sound: { kind: 'outboard', pitch: 0.95, cyl: 6 }, cargo: 4, tough: 1.6, crew: 2,
	},
	bluefin: {
		name: 'Bluefin 34 CC', maker: 'Bluefin Yachts', class: 'sport', type: 'boat', build: 'console', price: 135000,
		blurb: 'A 34 ft centre console on triple 350 hp V8 outboards. Heavy, dry and a cargo hauler that still runs 70.',
		dragTrim: 1.17, mass: 5200, hp: 1050, topSpeed: 70, launch: 0.4, propulsion: 'outboard', steer: 0.42, grip: 0.9, lean: 10, stability: 1.35, turn: { g: 1.25, r: 0.95 },
		hull: { L: 10.4, B: 3.2, tMax: 0.42, transomFrac: 0.9, bowPow: 1.6, bowRound: 1.2, sheerY0: 0.95, sheerYm: 1.05, sheerY1: 1.45, keelY: - 0.62, rocker0: 0.5, stemY: 1.05, deadrise0: 22, deadrise1: 42, chineFrac0: 0.86, chineFrac1: 0.55, flare: 1.35, strakes: 2 },
		livery: { a: 0xf4f5f6, b: 0x0b2d52, c: 0x14a3e0, d: 0x0b2d52, style: 3, gloss: 1 },
		sound: { kind: 'outboard', pitch: 0.82, cyl: 8 }, cargo: 6, tough: 1.3, crew: 1,
	},
	blade: {
		name: 'Blade F1 Tunnel', maker: 'Velo', class: 'offshore', type: 'boat', build: 'tunnel', price: 520000,
		blurb: 'A Formula 1 tunnel boat: 425 hp on 450 kg, a carbon safety cell and turns that pull 3 g. Light, savage and fragile.',
		dragTrim: 0.86, mass: 600, hp: 425, topSpeed: 124, launch: 0.9, propulsion: 'outboard', steer: 0.5, grip: 1.3, lean: 14, stability: 1.3, turn: { g: 3.0, r: 1.5 },
		hull: { L: 6.0, B: 2.1, tMax: 0.5, transomFrac: 0.97, bowPow: 1.4, bowRound: 1.05, sheerY0: 0.42, sheerYm: 0.45, sheerY1: 0.55, keelY: - 0.22, rocker0: 0.5, stemY: 0.38, deadrise0: 10, deadrise1: 24, chineFrac0: 0.95, chineFrac1: 0.7, tunnel: 0.6, flare: 1.05, strakes: 1 },
		livery: { a: 0xf4f5f6, b: 0x0050d0, c: 0xff3010, d: 0x111111, style: 2, gloss: 1 },
		sound: { kind: 'outboard', pitch: 1.35, cyl: 6 }, cargo: 1, tough: 0.6, crew: 1,
	},
	aurelia: {
		name: 'Aurelia 28 Runabout', maker: 'Lombardi', class: 'classic', type: 'boat', build: 'runabout', price: 245000,
		blurb: 'Hand-laid mahogany, chrome and red leather over twin V8 inboards. The fastest thing in the classic paddock, and the prettiest.',
		dragTrim: 0.76, mass: 2900, hp: 860, topSpeed: 52, launch: 0.4, propulsion: 'shaft', steer: 0.5, grip: 0.88, lean: 9, stability: 1.2, turn: { g: 1.0, r: 0.8 },
		hull: { L: 8.4, B: 2.5, tMax: 0.42, transomFrac: 0.78, bowPow: 1.7, bowRound: 1.25, sheerY0: 0.6, sheerYm: 0.68, sheerY1: 0.92, keelY: - 0.42, rocker0: 0.5, stemY: 0.74, deadrise0: 18, deadrise1: 34, chineFrac0: 0.84, chineFrac1: 0.55, flare: 1.25, strakes: 1, sternRound: 0.07 },
		livery: { a: 0x2a140b, b: 0xf2efe8, c: 0xb01a22, d: 0x101010, style: 0, gloss: 1 },
		sound: { kind: 'v8', pitch: 0.85, cyl: 8 }, cargo: 2, tough: 0.9, crew: 1,
	},
};

export const VEHICLE_ORDER = [ 'sprite', 'fury', 'riptide', 'hydra', 'bass', 'interceptor', 'bluefin', 'wavecutter', 'dayboat', 'apex', 'flatty', 'sprint', 'blade', 'hardtop', 'fang', 'sixpack', 'supercat', 'megacat', 'fuelhydro', 'turbine', 'lobster', 'sportfisher', 'aurelia' ];

export const MPH = 0.44704; // m/s per mph
export const KNOT = 0.514444;

// Liveries the paint shop offers (and the AI racers wear)
export const LIVERY_STYLES = [ 'Solid', 'Swoosh', 'Racing stripes', 'Two-tone', 'Flames', 'Tiger', 'Offshore', 'Shards' ];
export const PAINT_SWATCHES = [
	0xf4f5f6, 0xc9ccd0, 0x6b7077, 0x16181b, 0x050506, 0xd71920, 0x8e0f17, 0xff4a1a, 0xff8a00,
	0xffd400, 0xe8ff2e, 0x9dff2e, 0x2fd06a, 0x0b7a4b, 0x00c2b8, 0x14a3e0, 0x0050d0, 0x0b2d52,
	0x6a3dff, 0xc23dff, 0xff3db4, 0xffb3c8, 0xb08850, 0x5a3a1e,
];
