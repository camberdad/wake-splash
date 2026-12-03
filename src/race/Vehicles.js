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
// console, tunnel, runabout) or model = one of
// Water Wars' boats (public/models/boats, fitted as in its BoatCatalog); hull = CraftLines parameters.
//
// cargo: how many parcel slots the craft has for the delivery side jobs (Deliveries.js: bigger loads pay
// more); tough: how well it shrugs off knocks (fragile cargo takes hard landings / 1 / tough).
//
// Prices are game prices in the spirit of the real ones. Classes decide which events a craft can enter.

export const CLASSES = {
	'pwc-rec': { name: 'Rec Ski', short: 'REC', color: '#5fd3ff', blurb: 'Recreational jet skis: the entry class.' },
	'pwc-pro': { name: 'Pro Ski', short: 'PRO', color: '#ff7a3d', blurb: 'Supercharged performance skis and stand-ups.' },
	sport: { name: 'Sport Boat', short: 'SPORT', color: '#9cff6b', blurb: 'Bass boats and bowriders with big outboards.' },
	offshore: { name: 'Offshore', short: 'OFFSHORE', color: '#ffd23f', blurb: 'Offshore V-bottoms and catamarans: 100+ mph.' },
	unlimited: { name: 'Unlimited', short: 'UNLTD', color: '#ff3df0', blurb: 'Turbine hydroplanes. Nothing on water is faster.' },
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

	// ---------------------------------------------------------------- unlimited
	thunder: {
		name: 'Thunderbolt U-1', maker: 'Hydrodyne', class: 'unlimited', type: 'boat', build: 'hydro', price: 1650000,
		blurb: 'An unlimited hydroplane: a turbine from a helicopter, three points of contact and a rooster tail you can see from shore.',
		mass: 3100, hp: 3000, topSpeed: 168, launch: 0.6, propulsion: 'surface', steer: 0.22, grip: 0.8, lean: 4, stability: 1.6, turn: { g: 2.1, r: 0.65 },
		hull: { L: 9.2, B: 4.3, tMax: 0.62, transomFrac: 0.62, bowPow: 1.3, bowRound: 1.05, sheerY0: 0.55, sheerYm: 0.6, sheerY1: 0.75, keelY: - 0.2, rocker0: 0.3, stemY: 0.45, deadrise0: 4, deadrise1: 12, chineFrac0: 0.95, chineFrac1: 0.9, tunnel: 1.45, flare: 1.0, strakes: 0 },
		livery: { a: 0xf2f2f2, b: 0x0050d0, c: 0xff3010, d: 0x111111, style: 2, gloss: 1 },
		sound: { kind: 'turbine', pitch: 1.0 }, cargo: 1, tough: 0.7, crew: 1,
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

export const VEHICLE_ORDER = [ 'sprite', 'fury', 'riptide', 'hydra', 'bass', 'interceptor', 'bluefin', 'wavecutter', 'apex', 'blade', 'fang', 'thunder', 'lobster', 'sportfisher', 'aurelia' ];

export const MPH = 0.44704; // m/s per mph
export const KNOT = 0.514444;

// Liveries the paint shop offers (and the AI racers wear)
export const LIVERY_STYLES = [ 'Solid', 'Swoosh', 'Racing stripes', 'Two-tone', 'Flames', 'Tiger' ];
export const PAINT_SWATCHES = [
	0xf4f5f6, 0xc9ccd0, 0x6b7077, 0x16181b, 0x050506, 0xd71920, 0x8e0f17, 0xff4a1a, 0xff8a00,
	0xffd400, 0xe8ff2e, 0x9dff2e, 0x2fd06a, 0x0b7a4b, 0x00c2b8, 0x14a3e0, 0x0050d0, 0x0b2d52,
	0x6a3dff, 0xc23dff, 0xff3db4, 0xffb3c8, 0xb08850, 0x5a3a1e,
];
