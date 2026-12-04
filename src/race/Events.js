// The career: race events by class, unlocked by your rank (reputation, earned by finishing well).
//
// format:  circuit      laps of a loop course
//          sprint       point to point on an open course
//          drag         side by side, flat out, an eighth of a mile
//          timetrial    alone against the clock: gold / silver / bronze target times (prizes by medal)
//          elimination  the last-placed racer is out at the end of every lap (laps = field - 1)
//          duel         one on one against a named rival
//          endurance    a long race on a tank that won't last it: pit for fuel and repairs (stops: the
//                       stops it takes flat out; nursing the throttle stretches a tank)
// reverse: the loop run the other way round. sea / time: override the course's conditions.
// prizes by finishing position (time trial: gold, silver, bronze). Entry is free.
// region: where on the island it is raced (Career.js), from the course unless given.

import { cornerSpeed } from './Turning.js';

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
	endurance: { name: 'Endurance', blurb: 'A long race on a tank of fuel that won’t last it. Pull into the pit pontoon past the line for fuel and repairs, or nurse the throttle and gamble.' },
};

// the island's racing regions, by course (Career.js describes them)
export const TRACK_REGION = {
	bay: 'harbour', hairpins: 'harbour', drag: 'harbour', stacks: 'eastpoint', eastdash: 'eastpoint', points: 'southcoast', reef: 'southcoast',
	west: 'westcliffs', westdash: 'westcliffs', nwpass: 'westcliffs', eastcoast: 'eastcoast', cape: 'eastcoast', northdash: 'northshore',
	northloop: 'northshore', oval: 'bluewater', kite: 'bluewater', gp: 'island',
};

// v1.6 economy: every race pays this much more than the prize tables below say (rounded to $50)
export const PAYOUT = 1.75;
export const pay = ( v ) => Math.round( v * PAYOUT / 50 ) * 50;

export const E = ( o ) => {

	const e = { format: 'circuit', field: 6, ai: 1, skill: 0.5, rep: 0, region: TRACK_REGION[ o.track ], ...o };
	if ( e.prizes ) e.prizes = e.prizes.map( pay );
	return e;

};

// prizes down the field from the winner's (rounded to $50)
export const ladder = ( first, n ) => [ 1, 0.62, 0.39, 0.24, 0.145, 0.085, 0.05, 0.03 ].slice( 0, n ).map( ( f ) => Math.round( first * f / 50 ) * 50 );

export const EVENTS = [

	// ---------------------------------------------------------------- Rec Ski
	E( { id: 'rec-bay', name: 'Harbour Sprint Cup', class: 'pwc-rec', track: 'bay', laps: 3, prizes: [ 3000, 1900, 1200, 750, 450, 250 ], ai: 0.5, skill: 0.35 } ),
	E( { id: 'rec-tt', name: 'Bay Time Trial', class: 'pwc-rec', track: 'bay', format: 'timetrial', laps: 2, prizes: [ 1800, 1000, 550 ], field: 1 } ),
	E( { id: 'rec-drag', name: 'Ski Shootout', class: 'pwc-rec', track: 'drag', format: 'drag', laps: 1, prizes: [ 1600, 900, 500 ], field: 4, ai: 0.8, skill: 0.4 } ),
	E( { id: 'rec-hair', name: 'Hairpin Scramble', class: 'pwc-rec', track: 'hairpins', laps: 3, prizes: [ 3600, 2200, 1400, 800, 500, 300 ], ai: 0.8, skill: 0.45, rep: 40 } ),
	E( { id: 'rec-sunset', name: 'Sunset Sprint', class: 'pwc-rec', track: 'bay', reverse: true, laps: 3, time: 18.7, prizes: [ 4200, 2600, 1600, 950, 550, 300 ], ai: 1, skill: 0.5, rep: 80 } ),
	E( { id: 'rec-elim', name: 'Last Ski Standing', class: 'pwc-rec', track: 'bay', format: 'elimination', laps: 5, prizes: [ 5200, 3200, 2000, 1200, 700, 350 ], ai: 1.2, skill: 0.5, rep: 120 } ),
	E( { id: 'rec-points', name: 'Twin Points Rec Run', class: 'pwc-rec', track: 'points', laps: 1, prizes: [ 5600, 3400, 2100, 1300, 750, 400 ], ai: 1.4, skill: 0.55, rep: 170 } ),
	E( { id: 'rec-west', name: 'Cliffside Slalom', class: 'pwc-rec', track: 'west', laps: 2, prizes: [ 6400, 3900, 2400, 1450, 850, 450 ], ai: 1.8, skill: 0.6, rep: 230 } ),
	E( { id: 'rec-duel', name: 'Rival: Kai Moana', class: 'pwc-rec', track: 'stacks', format: 'duel', laps: 2, prizes: [ 8000, 600 ], field: 2, ai: 2.4, skill: 0.78, rival: 'Kai Moana', rep: 280 } ),

	// ---------------------------------------------------------------- Pro Ski
	E( { id: 'pro-bay', name: 'Pro Watercross: Bay', class: 'pwc-pro', track: 'bay', laps: 4, prizes: [ 10000, 6000, 3800, 2400, 1400, 850, 500 ], field: 7, ai: 0.8, skill: 0.5 } ),
	E( { id: 'pro-tt', name: 'Pro Time Trial: Hairpins', class: 'pwc-pro', track: 'hairpins', format: 'timetrial', laps: 2, prizes: [ 5500, 3200, 1900 ], field: 1 } ),
	E( { id: 'pro-hairr', name: 'Hairpins in Reverse', class: 'pwc-pro', track: 'hairpins', reverse: true, laps: 4, prizes: [ 11500, 7000, 4400, 2700, 1600, 950, 550 ], field: 7, ai: 1.1, skill: 0.55, rep: 80 } ),
	E( { id: 'pro-stacks', name: 'Sea Stack Showdown', class: 'pwc-pro', track: 'stacks', laps: 3, prizes: [ 12500, 7600, 4800, 2900, 1700, 1000, 600 ], field: 7, ai: 1.3, skill: 0.6, rep: 130 } ),
	E( { id: 'pro-west', name: 'Pro Watercross: Slalom', class: 'pwc-pro', track: 'west', laps: 2, prizes: [ 14000, 8500, 5300, 3200, 1900, 1100, 650 ], field: 7, ai: 1.6, skill: 0.62, rep: 180 } ),
	E( { id: 'pro-elim', name: 'Pro Elimination', class: 'pwc-pro', track: 'hairpins', format: 'elimination', laps: 6, prizes: [ 15500, 9500, 5900, 3600, 2100, 1200, 700 ], field: 7, ai: 1.8, skill: 0.65, rep: 240 } ),
	E( { id: 'pro-dash', name: 'West Coast Dash', class: 'pwc-pro', track: 'westdash', format: 'sprint', laps: 1, prizes: [ 16000, 9800, 6100, 3700, 2200, 1250, 750 ], field: 7, ai: 2, skill: 0.68, rep: 300 } ),
	E( { id: 'pro-points', name: 'Pro Endurance: Twin Points', class: 'pwc-pro', track: 'points', format: 'endurance', laps: 4, stops: 1, prizes: [ 19000, 11600, 7200, 4400, 2600, 1500, 900 ], field: 7, ai: 2.3, skill: 0.72, rep: 380 } ),
	E( { id: 'pro-dawn', name: 'Dawn Patrol', class: 'pwc-pro', track: 'points', reverse: true, laps: 2, time: 6.5, sea: 'Calm', prizes: [ 20000, 12200, 7600, 4600, 2700, 1600, 950 ], field: 7, ai: 2.5, skill: 0.75, rep: 460 } ),
	E( { id: 'pro-gp', name: 'Island Grand Prix: Skis', class: 'pwc-pro', track: 'gp', laps: 1, prizes: [ 30000, 18000, 11000, 6800, 4100, 2400, 1400 ], field: 7, ai: 3, skill: 0.82, rep: 560 } ),
	E( { id: 'pro-duel', name: 'Rival: Zara Quinn', class: 'pwc-pro', track: 'eastcoast', format: 'duel', laps: 2, prizes: [ 36000, 2500 ], field: 2, ai: 3.6, skill: 0.92, rival: 'Zara Quinn', rep: 680 } ),

	// ---------------------------------------------------------------- Sport boats
	E( { id: 'sport-points', name: 'Bass Blast', class: 'sport', track: 'points', laps: 2, prizes: [ 34000, 21000, 13000, 7800, 4700, 2900 ], ai: 0.8, skill: 0.5 } ),
	E( { id: 'sport-drag', name: 'Outboard Shootout', class: 'sport', track: 'drag', format: 'drag', laps: 1, prizes: [ 21000, 11500, 6300 ], field: 4, ai: 1.5, skill: 0.55 } ),
	E( { id: 'sport-tt', name: 'Sport Time Trial: Stacks', class: 'sport', track: 'stacks', format: 'timetrial', laps: 2, prizes: [ 16000, 9500, 5500 ], field: 1 } ),
	E( { id: 'sport-east', name: 'East Coast Run', class: 'sport', track: 'eastcoast', laps: 2, prizes: [ 42000, 26000, 16000, 9700, 5800, 3500 ], ai: 1.3, skill: 0.6, rep: 120 } ),
	E( { id: 'sport-west', name: 'Sport Boat Slalom', class: 'sport', track: 'west', laps: 2, prizes: [ 47000, 29000, 18000, 11000, 6600, 4000 ], ai: 1.8, skill: 0.65, rep: 200 } ),
	E( { id: 'sport-dash', name: 'East Coast Dash', class: 'sport', track: 'eastdash', format: 'sprint', laps: 1, prizes: [ 52000, 32000, 20000, 12000, 7300, 4400 ], ai: 2, skill: 0.68, rep: 260 } ),
	E( { id: 'sport-elim', name: 'Bass Elimination', class: 'sport', track: 'points', format: 'elimination', laps: 5, prizes: [ 58000, 36000, 22000, 13500, 8100, 4900 ], ai: 2.3, skill: 0.72, rep: 330 } ),
	E( { id: 'sport-gp', name: 'Island Grand Prix: Sport', class: 'sport', track: 'gp', laps: 1, prizes: [ 75000, 46000, 28000, 17000, 10000, 6000 ], ai: 2.8, skill: 0.8, rep: 420 } ),

	// ---------------------------------------------------------------- Offshore
	E( { id: 'off-oval', name: 'Blue Water Offshore', class: 'offshore', track: 'oval', laps: 3, prizes: [ 190000, 115000, 72000, 44000, 26000 ], field: 5, ai: 1, skill: 0.55 } ),
	E( { id: 'off-kite', name: 'Southern Kite', class: 'offshore', track: 'kite', laps: 2, prizes: [ 210000, 128000, 80000, 49000, 29000 ], field: 5, ai: 1.3, skill: 0.6, rep: 60 } ),
	E( { id: 'off-tt', name: 'Offshore Time Trial', class: 'offshore', track: 'oval', format: 'timetrial', laps: 1, prizes: [ 120000, 70000, 40000 ], field: 1 } ),
	E( { id: 'off-north', name: 'North Shore Sprint', class: 'offshore', track: 'northdash', format: 'sprint', laps: 1, prizes: [ 240000, 146000, 91000, 56000, 33000 ], field: 5, ai: 1.8, skill: 0.66, rep: 150 } ),
	E( { id: 'off-storm', name: 'Storm Oval (Reverse)', class: 'offshore', track: 'oval', reverse: true, laps: 4, sea: 'Rough', time: 17.5, prizes: [ 270000, 165000, 103000, 63000, 37000 ], field: 5, ai: 2.2, skill: 0.7, rep: 230 } ),
	E( { id: 'off-eastr', name: 'East Coast Run (Reverse)', class: 'offshore', track: 'eastcoast', reverse: true, laps: 2, prizes: [ 300000, 183000, 114000, 70000, 41000 ], field: 5, ai: 2.5, skill: 0.75, rep: 300 } ),
	E( { id: 'off-gp', name: 'Island Grand Prix: Offshore', class: 'offshore', track: 'gp', laps: 1, prizes: [ 390000, 238000, 148000, 90000, 53000 ], field: 5, ai: 2.8, skill: 0.8, rep: 380 } ),

	// ---------------------------------------------------------------- Unlimited
	E( { id: 'unl-oval', name: 'Thunder on the Oval', class: 'unlimited', track: 'oval', laps: 3, prizes: [ 680000, 400000, 240000, 145000 ], field: 4, ai: 1.5, skill: 0.6 } ),
	E( { id: 'unl-kite', name: 'Kite Thunder', class: 'unlimited', track: 'kite', laps: 3, prizes: [ 720000, 420000, 255000, 155000 ], field: 4, ai: 1.7, skill: 0.62 } ),
	E( { id: 'unl-tt', name: 'Unlimited Time Trial', class: 'unlimited', track: 'oval', format: 'timetrial', laps: 2, prizes: [ 420000, 250000, 140000 ], field: 1 } ),
	E( { id: 'unl-north', name: 'North Shore Blast', class: 'unlimited', track: 'northdash', format: 'sprint', laps: 1, prizes: [ 860000, 500000, 300000, 180000 ], field: 4, ai: 2.2, skill: 0.72, rep: 120 } ),
	E( { id: 'unl-gp', name: 'Unlimited Island Grand Prix', class: 'unlimited', track: 'gp', laps: 1, prizes: [ 1150000, 680000, 420000, 250000 ], field: 4, ai: 3, skill: 0.85, rep: 220 } ),
	E( { id: 'unl-duel', name: 'Rival: The Thunder King', class: 'unlimited', track: 'kite', format: 'duel', laps: 2, prizes: [ 1500000, 90000 ], field: 2, ai: 4, skill: 0.95, rival: 'Hank Doucette', rep: 300 } ),

	// ---------------------------------------------------------------- Classic
	E( { id: 'cls-derby', name: 'Lobster Boat Derby', class: 'classic', track: 'drag', format: 'drag', laps: 1, prizes: [ 9500, 5200, 2700 ], field: 4, ai: 0.8, skill: 0.5 } ),
	E( { id: 'cls-tt', name: 'Classic Time Trial', class: 'classic', track: 'bay', format: 'timetrial', laps: 1, prizes: [ 6000, 3500, 2000 ], field: 1 } ),
	E( { id: 'cls-bay', name: 'Harbour Parade Race', class: 'classic', track: 'bay', laps: 2, time: 18.4, prizes: [ 14000, 8500, 5000, 3000 ], field: 4, ai: 1.2, skill: 0.55, rep: 40 } ),
	E( { id: 'cls-points', name: 'Harbour Classic', class: 'classic', track: 'points', laps: 1, prizes: [ 19000, 11500, 6800, 4200 ], field: 4, ai: 1.5, skill: 0.6, rep: 80 } ),

	// ================================================================ around the island (v1.5)

	// ---- Harbour Bay
	E( { id: 'rec-end', name: 'Harbour 100', class: 'pwc-rec', track: 'bay', format: 'endurance', laps: 8, stops: 1, prizes: ladder( 7000, 6 ), ai: 1.1, skill: 0.5, rep: 60 } ),
	E( { id: 'pro-end', name: 'Pier to Pier Pro Enduro', class: 'pwc-pro', track: 'hairpins', format: 'endurance', laps: 8, stops: 1, prizes: ladder( 26000, 7 ), field: 7, ai: 1.6, skill: 0.62, rep: 260 } ),
	E( { id: 'cls-end', name: 'Lobstermen’s Long Haul', class: 'classic', track: 'bay', format: 'endurance', laps: 5, stops: 1, time: 6.8, prizes: ladder( 18000, 4 ), field: 4, ai: 1.3, skill: 0.55, rep: 60 } ),

	// ---- East Point
	E( { id: 'rec-stacks', name: 'Stacks Scramble', class: 'pwc-rec', track: 'stacks', laps: 3, prizes: ladder( 4600, 6 ), ai: 1.1, skill: 0.5, rep: 90 } ),
	E( { id: 'rec-edash', name: 'Headland Dash', class: 'pwc-rec', track: 'eastdash', format: 'sprint', laps: 1, prizes: ladder( 5000, 6 ), ai: 1.3, skill: 0.52, rep: 130 } ),
	E( { id: 'pro-stacks-end', name: 'Stacks Enduro', class: 'pwc-pro', track: 'stacks', format: 'endurance', laps: 9, stops: 1, prizes: ladder( 22000, 7 ), field: 7, ai: 1.5, skill: 0.6, rep: 200 } ),
	E( { id: 'cls-stacks', name: 'East Point Classic', class: 'classic', track: 'stacks', laps: 2, prizes: ladder( 15000, 4 ), field: 4, ai: 1.3, skill: 0.56, rep: 90 } ),

	// ---- South Coast: Twin Points and the reef
	E( { id: 'rec-reef', name: 'Smugglers’ Run', class: 'pwc-rec', track: 'reef', laps: 3, prizes: ladder( 5400, 6 ), ai: 1.3, skill: 0.55, rep: 150 } ),
	E( { id: 'rec-reef-tt', name: 'Reef Time Trial', class: 'pwc-rec', track: 'reef', format: 'timetrial', laps: 2, prizes: [ 2600, 1500, 800 ], field: 1, rep: 120 } ),
	E( { id: 'rec-points-end', name: 'Twin Points Enduro', class: 'pwc-rec', track: 'points', format: 'endurance', laps: 3, stops: 1, prizes: ladder( 8500, 6 ), ai: 1.5, skill: 0.56, rep: 190 } ),
	E( { id: 'pro-reef', name: 'Reef Raiders', class: 'pwc-pro', track: 'reef', reverse: true, laps: 4, prizes: ladder( 13500, 7 ), field: 7, ai: 1.4, skill: 0.6, rep: 160 } ),
	E( { id: 'sport-reef', name: 'Reef Runners', class: 'sport', track: 'reef', laps: 3, prizes: ladder( 44000, 6 ), ai: 1.4, skill: 0.62, rep: 180 } ),
	E( { id: 'sport-reef-tt', name: 'Sport Time Trial: Reef', class: 'sport', track: 'reef', format: 'timetrial', laps: 2, prizes: [ 18000, 10500, 6000 ], field: 1 } ),

	// ---- West Cliffs
	E( { id: 'rec-nw', name: 'Northwest Passage Run', class: 'pwc-rec', track: 'nwpass', laps: 2, prizes: ladder( 7000, 6 ), ai: 1.9, skill: 0.62, rep: 260 } ),
	E( { id: 'pro-nw', name: 'Passage Pro', class: 'pwc-pro', track: 'nwpass', laps: 3, prizes: ladder( 17500, 7 ), field: 7, ai: 2.1, skill: 0.7, rep: 330 } ),
	E( { id: 'sport-nw-end', name: 'West Cliffs 50', class: 'sport', track: 'nwpass', format: 'endurance', laps: 5, stops: 1, prizes: ladder( 80000, 6 ), ai: 2, skill: 0.68, rep: 300 } ),
	E( { id: 'off-nw', name: 'Northwest Thunder', class: 'offshore', track: 'nwpass', laps: 2, prizes: ladder( 230000, 5 ), field: 5, ai: 1.6, skill: 0.64, rep: 120 } ),
	E( { id: 'cls-west', name: 'Cliffside Classic', class: 'classic', track: 'west', laps: 1, prizes: ladder( 21000, 4 ), field: 4, ai: 1.6, skill: 0.62, rep: 140 } ),

	// ---- East Coast
	E( { id: 'pro-cape', name: 'Cape Breaker Pro', class: 'pwc-pro', track: 'cape', laps: 2, prizes: ladder( 22000, 7 ), field: 7, ai: 2.4, skill: 0.76, rep: 450 } ),
	E( { id: 'sport-cape', name: 'Cape Run', class: 'sport', track: 'cape', laps: 2, prizes: ladder( 56000, 6 ), ai: 2, skill: 0.7, rep: 280 } ),
	E( { id: 'sport-east-end', name: 'East Coast 200', class: 'sport', track: 'eastcoast', format: 'endurance', laps: 6, stops: 1, prizes: ladder( 95000, 6 ), ai: 2.3, skill: 0.72, rep: 360 } ),
	E( { id: 'off-cape', name: 'Cape Thunder', class: 'offshore', track: 'cape', reverse: true, laps: 3, prizes: ladder( 280000, 5 ), field: 5, ai: 2.2, skill: 0.7, rep: 260 } ),
	E( { id: 'unl-cape', name: 'Cape Fear', class: 'unlimited', track: 'cape', laps: 3, prizes: ladder( 820000, 4 ), field: 4, ai: 2, skill: 0.68, rep: 160 } ),

	// ---- North Shore
	E( { id: 'pro-ndash', name: 'North Shore Pro Sprint', class: 'pwc-pro', track: 'northdash', format: 'sprint', laps: 1, prizes: ladder( 23000, 7 ), field: 7, ai: 2.4, skill: 0.75, rep: 480 } ),
	E( { id: 'sport-nloop', name: 'Northern Swell', class: 'sport', track: 'northloop', laps: 2, prizes: ladder( 62000, 6 ), ai: 2.3, skill: 0.72, rep: 380 } ),
	E( { id: 'off-nloop', name: 'North Shore Circuit', class: 'offshore', track: 'northloop', laps: 3, prizes: ladder( 270000, 5 ), field: 5, ai: 2.2, skill: 0.7, rep: 240 } ),
	E( { id: 'off-nloop-end', name: 'North Shore 300', class: 'offshore', track: 'northloop', format: 'endurance', laps: 6, stops: 1, prizes: ladder( 450000, 5 ), field: 5, ai: 2.5, skill: 0.75, rep: 340 } ),
	E( { id: 'unl-nloop', name: 'Thunder North', class: 'unlimited', track: 'northloop', laps: 3, prizes: ladder( 900000, 4 ), field: 4, ai: 2.4, skill: 0.74, rep: 180 } ),

	// ---- Blue Water
	E( { id: 'pro-oval-end', name: 'Blue Water Ski Marathon', class: 'pwc-pro', track: 'oval', format: 'endurance', laps: 3, stops: 1, prizes: ladder( 34000, 7 ), field: 7, ai: 2.6, skill: 0.78, rep: 520 } ),
	E( { id: 'sport-kite', name: 'Sport Kite', class: 'sport', track: 'kite', laps: 2, prizes: ladder( 60000, 6 ), ai: 2.2, skill: 0.72, rep: 300 } ),
	E( { id: 'off-kite-end', name: 'Kite 12', class: 'offshore', track: 'kite', format: 'endurance', laps: 6, stops: 1, prizes: ladder( 420000, 5 ), field: 5, ai: 2.4, skill: 0.74, rep: 320 } ),
	E( { id: 'unl-oval-end', name: 'Blue Water 500', class: 'unlimited', track: 'oval', format: 'endurance', laps: 8, stops: 2, prizes: ladder( 1600000, 4 ), field: 4, ai: 2.6, skill: 0.78, rep: 240 } ),

	// ---- Round the Island
	E( { id: 'rec-gp', name: 'Island Rec Tour', class: 'pwc-rec', track: 'gp', laps: 1, prizes: ladder( 9000, 6 ), ai: 2, skill: 0.65, rep: 320 } ),
	E( { id: 'cls-gp', name: 'Classic Round the Island', class: 'classic', track: 'gp', laps: 1, prizes: ladder( 26000, 4 ), field: 4, ai: 1.8, skill: 0.66, rep: 150 } ),
	E( { id: 'pro-gp-end', name: 'Round the Island Marathon: Skis', class: 'pwc-pro', track: 'gp', format: 'endurance', laps: 3, stops: 2, prizes: ladder( 48000, 7 ), field: 7, ai: 3, skill: 0.82, rep: 640 } ),
	E( { id: 'sport-gp-end', name: 'Round the Island Marathon: Sport', class: 'sport', track: 'gp', format: 'endurance', laps: 3, stops: 1, prizes: ladder( 120000, 6 ), ai: 2.8, skill: 0.8, rep: 480 } ),
	E( { id: 'off-gp-end', name: 'Island 1000', class: 'offshore', track: 'gp', format: 'endurance', laps: 4, stops: 1, prizes: ladder( 600000, 5 ), field: 5, ai: 2.9, skill: 0.82, rep: 440 } ),
	E( { id: 'unl-gp-end', name: 'Unlimited Island Endurance', class: 'unlimited', track: 'gp', format: 'endurance', laps: 5, stops: 2, prizes: ladder( 2000000, 4 ), field: 4, ai: 3.2, skill: 0.88, rep: 300 } ),
];

// the vehicles the AI race in each class
export const CLASS_FIELD = {
	'pwc-rec': [ 'sprite' ],
	'pwc-pro': [ 'riptide', 'hydra', 'fury', 'riptide', 'hydra' ],
	sport: [ 'bass', 'interceptor', 'wavecutter', 'bluefin', 'dayboat', 'bass' ],
	offshore: [ 'apex', 'fang', 'blade', 'flatty', 'sprint', 'hardtop', 'apex' ],
	unlimited: [ 'supercat', 'sixpack', 'supercat', 'sixpack' ],
	classic: [ 'lobster', 'sportfisher', 'aurelia', 'lobster' ],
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
export function trialTargets( path, laps, topMph, turn ) {

	const vTop = topMph * 0.44704;
	let t = 0;
	const step = 4;
	for ( let s = 0; s < path.length; s += step ) {

		const vc = cornerSpeed( turn, path.at( s ).k, 0.85 );
		t += step / Math.max( 5, Math.min( vTop * 0.93, vc ) );

	}

	// (a standing start: a few seconds to get up to speed)
	const gold = t * laps + 3.5;
	return { gold, silver: gold * 1.07, bronze: gold * 1.16 };

}
