// The career: race events by class, unlocked by your rank (reputation, earned by finishing well).
//
// format:  circuit      laps of a loop course
//          sprint       point to point on an open course
//          drag         side by side, flat out, an eighth of a mile
//          timetrial    alone against the clock: gold / silver / bronze target times (prizes by medal)
//          elimination  the last-placed racer is out at the end of every lap (laps = field - 1)
//          duel         one on one against a named rival
// reverse: the loop run the other way round. sea / time: override the course's conditions.
// prizes by finishing position (time trial: gold, silver, bronze). entry is paid when you start.

export const RANKS = [
	{ name: 'Rookie', rep: 0, color: '#9fb3c8' },
	{ name: 'Amateur', rep: 100, color: '#7affc9' },
	{ name: 'Club Racer', rep: 250, color: '#3de0ff' },
	{ name: 'Semi-Pro', rep: 500, color: '#6a8bff' },
	{ name: 'Pro', rep: 900, color: '#c23dff' },
	{ name: 'Elite', rep: 1500, color: '#ff3db4' },
	{ name: 'Champion', rep: 2400, color: '#ff8a00' },
	{ name: 'Legend', rep: 3600, color: '#ffd23f' },
];

export function rankFor( rep ) {

	let i = 0;
	while ( i + 1 < RANKS.length && rep >= RANKS[ i + 1 ].rep ) i ++;
	const r = RANKS[ i ], next = RANKS[ i + 1 ] || null;
	return { index: i, ...r, next, progress: next ? ( rep - r.rep ) / ( next.rep - r.rep ) : 1 };

}

// reputation scales with the class (the big leagues count for more)
export const CLASS_REP = { 'pwc-rec': 1, 'pwc-pro': 1.4, sport: 1.7, offshore: 2.2, unlimited: 2.8, classic: 1.2 };

export const FORMATS = {
	circuit: { name: 'Circuit', blurb: 'Laps of the course. First across the line wins.' },
	sprint: { name: 'Sprint', blurb: 'Point to point: no laps, no second chances.' },
	drag: { name: 'Drag race', blurb: 'An eighth of a mile, side by side, flat out.' },
	timetrial: { name: 'Time trial', blurb: 'Alone against the clock: beat the gold, silver or bronze time.' },
	elimination: { name: 'Elimination', blurb: 'The last racer at the end of each lap is out. Survive to win.' },
	duel: { name: 'Rival duel', blurb: 'One on one against a named rival.' },
};

const E = ( o ) => ( { format: 'circuit', field: 6, ai: 1, skill: 0.5, rep: 0, ...o } );

export const EVENTS = [

	// ---------------------------------------------------------------- Rec Ski
	E( { id: 'rec-bay', name: 'Harbour Sprint Cup', class: 'pwc-rec', track: 'bay', laps: 3, entry: 150, prizes: [ 3000, 1900, 1200, 750, 450, 250 ], ai: 0.5, skill: 0.35 } ),
	E( { id: 'rec-tt', name: 'Bay Time Trial', class: 'pwc-rec', track: 'bay', format: 'timetrial', laps: 2, entry: 50, prizes: [ 1800, 1000, 550 ], field: 1 } ),
	E( { id: 'rec-drag', name: 'Ski Shootout', class: 'pwc-rec', track: 'drag', format: 'drag', laps: 1, entry: 100, prizes: [ 1600, 900, 500 ], field: 4, ai: 0.8, skill: 0.4 } ),
	E( { id: 'rec-hair', name: 'Hairpin Scramble', class: 'pwc-rec', track: 'hairpins', laps: 3, entry: 200, prizes: [ 3600, 2200, 1400, 800, 500, 300 ], ai: 0.8, skill: 0.45, rep: 40 } ),
	E( { id: 'rec-sunset', name: 'Sunset Sprint', class: 'pwc-rec', track: 'bay', reverse: true, laps: 3, time: 18.7, entry: 250, prizes: [ 4200, 2600, 1600, 950, 550, 300 ], ai: 1, skill: 0.5, rep: 80 } ),
	E( { id: 'rec-elim', name: 'Last Ski Standing', class: 'pwc-rec', track: 'bay', format: 'elimination', laps: 5, entry: 300, prizes: [ 5200, 3200, 2000, 1200, 700, 350 ], ai: 1.2, skill: 0.5, rep: 120 } ),
	E( { id: 'rec-points', name: 'Twin Points Rec Run', class: 'pwc-rec', track: 'points', laps: 1, entry: 350, prizes: [ 5600, 3400, 2100, 1300, 750, 400 ], ai: 1.4, skill: 0.55, rep: 170 } ),
	E( { id: 'rec-west', name: 'Cliffside Slalom', class: 'pwc-rec', track: 'west', laps: 2, entry: 400, prizes: [ 6400, 3900, 2400, 1450, 850, 450 ], ai: 1.8, skill: 0.6, rep: 230 } ),
	E( { id: 'rec-duel', name: 'Rival: Kai Moana', class: 'pwc-rec', track: 'stacks', format: 'duel', laps: 2, entry: 500, prizes: [ 8000, 600 ], field: 2, ai: 2.4, skill: 0.78, rival: 'Kai Moana', rep: 280 } ),

	// ---------------------------------------------------------------- Pro Ski
	E( { id: 'pro-bay', name: 'Pro Watercross: Bay', class: 'pwc-pro', track: 'bay', laps: 4, entry: 800, prizes: [ 10000, 6000, 3800, 2400, 1400, 850, 500 ], field: 7, ai: 0.8, skill: 0.5 } ),
	E( { id: 'pro-tt', name: 'Pro Time Trial: Hairpins', class: 'pwc-pro', track: 'hairpins', format: 'timetrial', laps: 2, entry: 300, prizes: [ 5500, 3200, 1900 ], field: 1 } ),
	E( { id: 'pro-hairr', name: 'Hairpins in Reverse', class: 'pwc-pro', track: 'hairpins', reverse: true, laps: 4, entry: 900, prizes: [ 11500, 7000, 4400, 2700, 1600, 950, 550 ], field: 7, ai: 1.1, skill: 0.55, rep: 80 } ),
	E( { id: 'pro-stacks', name: 'Sea Stack Showdown', class: 'pwc-pro', track: 'stacks', laps: 3, entry: 1000, prizes: [ 12500, 7600, 4800, 2900, 1700, 1000, 600 ], field: 7, ai: 1.3, skill: 0.6, rep: 130 } ),
	E( { id: 'pro-west', name: 'Pro Watercross: Slalom', class: 'pwc-pro', track: 'west', laps: 2, entry: 1200, prizes: [ 14000, 8500, 5300, 3200, 1900, 1100, 650 ], field: 7, ai: 1.6, skill: 0.62, rep: 180 } ),
	E( { id: 'pro-elim', name: 'Pro Elimination', class: 'pwc-pro', track: 'hairpins', format: 'elimination', laps: 6, entry: 1200, prizes: [ 15500, 9500, 5900, 3600, 2100, 1200, 700 ], field: 7, ai: 1.8, skill: 0.65, rep: 240 } ),
	E( { id: 'pro-dash', name: 'West Coast Dash', class: 'pwc-pro', track: 'westdash', format: 'sprint', laps: 1, entry: 1300, prizes: [ 16000, 9800, 6100, 3700, 2200, 1250, 750 ], field: 7, ai: 2, skill: 0.68, rep: 300 } ),
	E( { id: 'pro-points', name: 'Pro Endurance: Twin Points', class: 'pwc-pro', track: 'points', laps: 3, entry: 1500, prizes: [ 19000, 11600, 7200, 4400, 2600, 1500, 900 ], field: 7, ai: 2.3, skill: 0.72, rep: 380 } ),
	E( { id: 'pro-dawn', name: 'Dawn Patrol', class: 'pwc-pro', track: 'points', reverse: true, laps: 2, time: 6.5, sea: 'Calm', entry: 1600, prizes: [ 20000, 12200, 7600, 4600, 2700, 1600, 950 ], field: 7, ai: 2.5, skill: 0.75, rep: 460 } ),
	E( { id: 'pro-gp', name: 'Island Grand Prix: Skis', class: 'pwc-pro', track: 'gp', laps: 1, entry: 2500, prizes: [ 30000, 18000, 11000, 6800, 4100, 2400, 1400 ], field: 7, ai: 3, skill: 0.82, rep: 560 } ),
	E( { id: 'pro-duel', name: 'Rival: Zara Quinn', class: 'pwc-pro', track: 'eastcoast', format: 'duel', laps: 2, entry: 3000, prizes: [ 36000, 2500 ], field: 2, ai: 3.6, skill: 0.92, rival: 'Zara Quinn', rep: 680 } ),

	// ---------------------------------------------------------------- Sport boats
	E( { id: 'sport-points', name: 'Bass Blast', class: 'sport', track: 'points', laps: 2, entry: 3000, prizes: [ 34000, 21000, 13000, 7800, 4700, 2900 ], ai: 0.8, skill: 0.5 } ),
	E( { id: 'sport-drag', name: 'Outboard Shootout', class: 'sport', track: 'drag', format: 'drag', laps: 1, entry: 2000, prizes: [ 21000, 11500, 6300 ], field: 4, ai: 1.5, skill: 0.55 } ),
	E( { id: 'sport-tt', name: 'Sport Time Trial: Stacks', class: 'sport', track: 'stacks', format: 'timetrial', laps: 2, entry: 1000, prizes: [ 16000, 9500, 5500 ], field: 1 } ),
	E( { id: 'sport-east', name: 'East Coast Run', class: 'sport', track: 'eastcoast', laps: 2, entry: 4000, prizes: [ 42000, 26000, 16000, 9700, 5800, 3500 ], ai: 1.3, skill: 0.6, rep: 120 } ),
	E( { id: 'sport-west', name: 'Sport Boat Slalom', class: 'sport', track: 'west', laps: 2, entry: 4500, prizes: [ 47000, 29000, 18000, 11000, 6600, 4000 ], ai: 1.8, skill: 0.65, rep: 200 } ),
	E( { id: 'sport-dash', name: 'East Coast Dash', class: 'sport', track: 'eastdash', format: 'sprint', laps: 1, entry: 5000, prizes: [ 52000, 32000, 20000, 12000, 7300, 4400 ], ai: 2, skill: 0.68, rep: 260 } ),
	E( { id: 'sport-elim', name: 'Bass Elimination', class: 'sport', track: 'points', format: 'elimination', laps: 5, entry: 5500, prizes: [ 58000, 36000, 22000, 13500, 8100, 4900 ], ai: 2.3, skill: 0.72, rep: 330 } ),
	E( { id: 'sport-gp', name: 'Island Grand Prix: Sport', class: 'sport', track: 'gp', laps: 1, entry: 7000, prizes: [ 75000, 46000, 28000, 17000, 10000, 6000 ], ai: 2.8, skill: 0.8, rep: 420 } ),

	// ---------------------------------------------------------------- Offshore
	E( { id: 'off-oval', name: 'Blue Water Offshore', class: 'offshore', track: 'oval', laps: 3, entry: 20000, prizes: [ 190000, 115000, 72000, 44000, 26000 ], field: 5, ai: 1, skill: 0.55 } ),
	E( { id: 'off-kite', name: 'Southern Kite', class: 'offshore', track: 'kite', laps: 2, entry: 22000, prizes: [ 210000, 128000, 80000, 49000, 29000 ], field: 5, ai: 1.3, skill: 0.6, rep: 60 } ),
	E( { id: 'off-tt', name: 'Offshore Time Trial', class: 'offshore', track: 'oval', format: 'timetrial', laps: 1, entry: 8000, prizes: [ 120000, 70000, 40000 ], field: 1 } ),
	E( { id: 'off-north', name: 'North Shore Sprint', class: 'offshore', track: 'northdash', format: 'sprint', laps: 1, entry: 25000, prizes: [ 240000, 146000, 91000, 56000, 33000 ], field: 5, ai: 1.8, skill: 0.66, rep: 150 } ),
	E( { id: 'off-storm', name: 'Storm Oval (Reverse)', class: 'offshore', track: 'oval', reverse: true, laps: 4, sea: 'Rough', time: 17.5, entry: 28000, prizes: [ 270000, 165000, 103000, 63000, 37000 ], field: 5, ai: 2.2, skill: 0.7, rep: 230 } ),
	E( { id: 'off-eastr', name: 'East Coast Run (Reverse)', class: 'offshore', track: 'eastcoast', reverse: true, laps: 2, entry: 32000, prizes: [ 300000, 183000, 114000, 70000, 41000 ], field: 5, ai: 2.5, skill: 0.75, rep: 300 } ),
	E( { id: 'off-gp', name: 'Island Grand Prix: Offshore', class: 'offshore', track: 'gp', laps: 1, entry: 40000, prizes: [ 390000, 238000, 148000, 90000, 53000 ], field: 5, ai: 2.8, skill: 0.8, rep: 380 } ),

	// ---------------------------------------------------------------- Unlimited
	E( { id: 'unl-oval', name: 'Thunder on the Oval', class: 'unlimited', track: 'oval', laps: 3, entry: 60000, prizes: [ 680000, 400000, 240000, 145000 ], field: 4, ai: 1.5, skill: 0.6 } ),
	E( { id: 'unl-kite', name: 'Kite Thunder', class: 'unlimited', track: 'kite', laps: 3, entry: 65000, prizes: [ 720000, 420000, 255000, 155000 ], field: 4, ai: 1.7, skill: 0.62 } ),
	E( { id: 'unl-tt', name: 'Unlimited Time Trial', class: 'unlimited', track: 'oval', format: 'timetrial', laps: 2, entry: 30000, prizes: [ 420000, 250000, 140000 ], field: 1 } ),
	E( { id: 'unl-north', name: 'North Shore Blast', class: 'unlimited', track: 'northdash', format: 'sprint', laps: 1, entry: 80000, prizes: [ 860000, 500000, 300000, 180000 ], field: 4, ai: 2.2, skill: 0.72, rep: 120 } ),
	E( { id: 'unl-gp', name: 'Unlimited Island Grand Prix', class: 'unlimited', track: 'gp', laps: 1, entry: 100000, prizes: [ 1150000, 680000, 420000, 250000 ], field: 4, ai: 3, skill: 0.85, rep: 220 } ),
	E( { id: 'unl-duel', name: 'Rival: The Thunder King', class: 'unlimited', track: 'kite', format: 'duel', laps: 2, entry: 120000, prizes: [ 1500000, 90000 ], field: 2, ai: 4, skill: 0.95, rival: 'Hank Doucette', rep: 300 } ),

	// ---------------------------------------------------------------- Classic
	E( { id: 'cls-derby', name: 'Lobster Boat Derby', class: 'classic', track: 'drag', format: 'drag', laps: 1, entry: 500, prizes: [ 9500, 5200, 2700 ], field: 4, ai: 0.8, skill: 0.5 } ),
	E( { id: 'cls-tt', name: 'Classic Time Trial', class: 'classic', track: 'bay', format: 'timetrial', laps: 1, entry: 300, prizes: [ 6000, 3500, 2000 ], field: 1 } ),
	E( { id: 'cls-bay', name: 'Harbour Parade Race', class: 'classic', track: 'bay', laps: 2, time: 18.4, entry: 900, prizes: [ 14000, 8500, 5000, 3000 ], field: 4, ai: 1.2, skill: 0.55, rep: 40 } ),
	E( { id: 'cls-points', name: 'Harbour Classic', class: 'classic', track: 'points', laps: 1, entry: 1500, prizes: [ 19000, 11500, 6800, 4200 ], field: 4, ai: 1.5, skill: 0.6, rep: 80 } ),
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

// a rival's colours: black and gold, the same every time you meet them
export const RIVAL_LIVERY = { a: 0x0b0b0d, b: 0xffd23f, c: 0xff4a1a, d: 0x0b0b0d, style: 4, gloss: 1 };

export const DIFFICULTY = { easy: { skill: - 0.2, ai: - 0.8, rubber: 0.04 }, normal: { skill: 0, ai: 0, rubber: 0.02 }, hard: { skill: 0.15, ai: 0.8, rubber: 0 } };

// a time trial's target times (s): the craft's pace round the course (its top speed, the corners, the
// laps), gold for a near-perfect run
export function trialTargets( path, laps, topMph, turnG ) {

	const vTop = topMph * 0.44704;
	let t = 0;
	const step = 4;
	for ( let s = 0; s < path.length; s += step ) {

		const k = Math.abs( path.at( s ).k );
		const vc = k > 1e-4 ? Math.sqrt( turnG * 9.81 * 0.85 / k ) : vTop;
		t += step / Math.max( 5, Math.min( vTop * 0.93, vc ) );

	}

	// (a standing start: a few seconds to get up to speed)
	const gold = t * laps + 3.5;
	return { gold, silver: gold * 1.07, bronze: gold * 1.16 };

}
