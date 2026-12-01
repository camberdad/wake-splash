// The career: race events by class. You enter with a craft of the event's class (your garage); the
// field is drawn from the class's vehicles with upgrades around the event's level. prizes by finishing
// position; entry is paid when you start. Tiers unlock with reputation (earned by finishing well).

export const EVENTS = [

	// ---------------------------------------------------------------- Rec Ski
	{ id: 'rec-bay', name: 'Harbour Sprint Cup', class: 'pwc-rec', track: 'bay', laps: 3, entry: 150, prizes: [ 2400, 1500, 950, 600, 350, 200 ], field: 6, ai: 0.5, skill: 0.35, rep: 0 },
	{ id: 'rec-drag', name: 'Ski Shootout', class: 'pwc-rec', track: 'drag', laps: 1, entry: 100, prizes: [ 1300, 700, 400 ], field: 4, ai: 0.8, skill: 0.4, rep: 0 },
	{ id: 'rec-points', name: 'Twin Points Rec Run', class: 'pwc-rec', track: 'points', laps: 1, entry: 300, prizes: [ 4200, 2600, 1600, 900, 500, 300 ], field: 6, ai: 1.2, skill: 0.5, rep: 60 },
	{ id: 'rec-west', name: 'Cliffside Slalom', class: 'pwc-rec', track: 'west', laps: 2, entry: 350, prizes: [ 5000, 3000, 1800, 1000, 600, 300 ], field: 6, ai: 1.8, skill: 0.6, rep: 140 },

	// ---------------------------------------------------------------- Pro Ski
	{ id: 'pro-bay', name: 'Pro Watercross: Bay', class: 'pwc-pro', track: 'bay', laps: 4, entry: 800, prizes: [ 9000, 5500, 3500, 2200, 1300, 800, 500 ], field: 7, ai: 0.8, skill: 0.5, rep: 0 },
	{ id: 'pro-west', name: 'Pro Watercross: Slalom', class: 'pwc-pro', track: 'west', laps: 2, entry: 1200, prizes: [ 13000, 8000, 5000, 3000, 1800, 1000, 600 ], field: 7, ai: 1.5, skill: 0.6, rep: 100 },
	{ id: 'pro-points', name: 'Pro Endurance: Twin Points', class: 'pwc-pro', track: 'points', laps: 2, entry: 1500, prizes: [ 17000, 10500, 6500, 4000, 2400, 1400, 800 ], field: 7, ai: 2.2, skill: 0.7, rep: 220 },
	{ id: 'pro-gp', name: 'Island Grand Prix: Skis', class: 'pwc-pro', track: 'gp', laps: 1, entry: 2500, prizes: [ 28000, 17000, 10500, 6500, 4000, 2400, 1400 ], field: 7, ai: 3.0, skill: 0.82, rep: 380 },

	// ---------------------------------------------------------------- Sport boats
	{ id: 'sport-points', name: 'Bass Blast', class: 'sport', track: 'points', laps: 2, entry: 3000, prizes: [ 32000, 20000, 12500, 7500, 4500, 2800 ], field: 6, ai: 0.8, skill: 0.5, rep: 0 },
	{ id: 'sport-drag', name: 'Outboard Shootout', class: 'sport', track: 'drag', laps: 1, entry: 2000, prizes: [ 20000, 11000, 6000 ], field: 4, ai: 1.5, skill: 0.55, rep: 0 },
	{ id: 'sport-west', name: 'Sport Boat Slalom', class: 'sport', track: 'west', laps: 2, entry: 4500, prizes: [ 45000, 28000, 17500, 10500, 6500, 4000 ], field: 6, ai: 1.8, skill: 0.65, rep: 150 },
	{ id: 'sport-gp', name: 'Island Grand Prix: Sport', class: 'sport', track: 'gp', laps: 1, entry: 7000, prizes: [ 72000, 45000, 28000, 17000, 10000, 6000 ], field: 6, ai: 2.8, skill: 0.8, rep: 320 },

	// ---------------------------------------------------------------- Offshore
	{ id: 'off-oval', name: 'Blue Water Offshore', class: 'offshore', track: 'oval', laps: 3, entry: 20000, prizes: [ 180000, 110000, 70000, 42000, 25000 ], field: 5, ai: 1.0, skill: 0.55, rep: 0 },
	{ id: 'off-points', name: 'Offshore Twin Points', class: 'offshore', track: 'points', laps: 2, entry: 25000, prizes: [ 230000, 140000, 88000, 52000, 31000 ], field: 5, ai: 1.8, skill: 0.65, rep: 150 },
	{ id: 'off-gp', name: 'Island Grand Prix: Offshore', class: 'offshore', track: 'gp', laps: 1, entry: 40000, prizes: [ 380000, 230000, 140000, 85000, 50000 ], field: 5, ai: 2.8, skill: 0.8, rep: 320 },

	// ---------------------------------------------------------------- Unlimited
	{ id: 'unl-oval', name: 'Thunder on the Oval', class: 'unlimited', track: 'oval', laps: 3, entry: 60000, prizes: [ 650000, 380000, 230000, 140000 ], field: 4, ai: 1.5, skill: 0.6, rep: 0 },
	{ id: 'unl-gp', name: 'Unlimited Island Grand Prix', class: 'unlimited', track: 'gp', laps: 1, entry: 100000, prizes: [ 1100000, 650000, 400000, 240000 ], field: 4, ai: 3.0, skill: 0.85, rep: 200 },

	// ---------------------------------------------------------------- Classic
	{ id: 'cls-derby', name: 'Lobster Boat Derby', class: 'classic', track: 'drag', laps: 1, entry: 500, prizes: [ 9000, 5000, 2500 ], field: 4, ai: 0.8, skill: 0.5, rep: 0 },
	{ id: 'cls-points', name: 'Harbour Classic', class: 'classic', track: 'points', laps: 1, entry: 1500, prizes: [ 18000, 11000, 6500, 4000 ], field: 4, ai: 1.5, skill: 0.6, rep: 60 },
];

// the vehicles the AI race in each class
export const CLASS_FIELD = {
	'pwc-rec': [ 'sprite' ],
	'pwc-pro': [ 'riptide', 'hydra', 'fury', 'riptide', 'hydra' ],
	sport: [ 'bass', 'bass', 'wavecutter' ],
	offshore: [ 'apex', 'fang', 'apex' ],
	unlimited: [ 'thunder' ],
	classic: [ 'lobster', 'sportfisher', 'lobster' ],
};

export const AI_NAMES = [
	'Kai Moana', 'Rosa Vega', 'Dex Marlowe', 'Jun Tanaka', 'Lena Brandt', 'Marco Ricci', 'Ayo Okafor', 'Skye Fletcher',
	'Tomas Novak', 'Ines Duarte', 'Cole Harlan', 'Mia Laurent', 'Rafe Calder', 'Noor Haddad', 'Bo Lindqvist', 'Pia Sorensen',
	'Theo Kaplan', 'Zara Quinn', 'Hank Doucette', 'Lou Petrakis', 'Remy Alcott', 'Sasha Volkov', 'Nate Ruiz', 'Gigi Ferraro',
];

export const AI_LIVERIES = [
	{ a: 0x0050d0, b: 0xf4f5f6, c: 0xffd400, d: 0x0b2d52, style: 1 },
	{ a: 0x16181b, b: 0xff4a1a, c: 0xf4f5f6, d: 0x050506, style: 3 },
	{ a: 0xf4f5f6, b: 0x2fd06a, c: 0x16181b, d: 0x16181b, style: 2 },
	{ a: 0xffd400, b: 0x16181b, c: 0xd71920, d: 0x16181b, style: 5 },
	{ a: 0x6a3dff, b: 0x00c2b8, c: 0xf4f5f6, d: 0x0b2d52, style: 1 },
	{ a: 0xd71920, b: 0xf4f5f6, c: 0x0050d0, d: 0x16181b, style: 2 },
	{ a: 0x0b7a4b, b: 0xffd400, c: 0xf4f5f6, d: 0x050506, style: 3 },
	{ a: 0xff3db4, b: 0x16181b, c: 0xf4f5f6, d: 0x16181b, style: 4 },
	{ a: 0xff8a00, b: 0x0b2d52, c: 0xf4f5f6, d: 0x0b2d52, style: 1 },
	{ a: 0x00c2b8, b: 0x16181b, c: 0xe8ff2e, d: 0x16181b, style: 5 },
];

export const DIFFICULTY = { easy: { skill: - 0.2, ai: - 0.8, rubber: 0.04 }, normal: { skill: 0, ai: 0, rubber: 0.02 }, hard: { skill: 0.15, ai: 0.8, rubber: 0 } };
