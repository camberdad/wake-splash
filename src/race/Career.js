// The career round the island: eight racing regions, each with its own events, a championship (or two)
// and its own place on the map; sponsors who pay for results; and the trophies for the championships.
//
//   REGIONS    where on the island: the courses raced there, the map's label, the rank (reputation) that
//              opens it (or any result there already: an older career keeps what it raced)
//   SERIES     championships: a season of rounds against the same named field, points for every place
//              (25-18-15-12-10-8-6-4), a purse and a trophy for the top three at the end. The rounds
//              are events (SERIES_EVENTS) raced in order; the last is often an endurance race.
//   SPONSORS   a contract for so many races: a signing fee, a bonus per race for their goals (a share
//              of the event's winning prize), and a bonus for hitting the contract's target. Each also
//              has a home zone on the map (a region's water, r metres round its marker): riding there
//              in a craft they back pays by the kilometre, with bonuses for every 5 km and for top speeds
//              hit there (once each per contract), in free ride or in a race (SponsorRide.js)
//
// RaceState keeps the progress (series standings, the sponsor, trophies); RaceMenu draws the map.

import { E, EVENTS, ladder, CLASS_FIELD, AI_NAMES, pay } from './Events.js';
import { CLASSES } from './Vehicles.js';

export const REGIONS = [
	{ id: 'harbour', name: 'Harbour Bay', rep: 0, at: [ 0, 200 ], r: 260, color: '#3de0ff',
		blurb: 'Home water: the bay under the village, the pier head and the drag strip. Every career starts here.' },
	{ id: 'eastpoint', name: 'East Point', rep: 60, at: [ 330, 400 ], r: 300, color: '#7affc9',
		blurb: 'Out past the sea stacks off the east headland, where the bay meets the swell.' },
	{ id: 'southcoast', name: 'South Coast', rep: 120, at: [ - 330, 470 ], r: 330, color: '#ffd23f',
		blurb: 'Twin Points’ long sweepers and the shallow, twisting reefs off the south-west point.' },
	{ id: 'westcliffs', name: 'West Cliffs', rep: 200, at: [ - 700, - 150 ], r: 420, color: '#c23dff',
		blurb: 'Slaloms under the west cliffs and the long passage round the north-west corner.' },
	{ id: 'eastcoast', name: 'East Coast', rep: 300, at: [ 760, - 300 ], r: 420, color: '#ff8a00',
		blurb: 'Open water up the east cliffs to the cape, where the ocean swell breaks.' },
	{ id: 'bluewater', name: 'Blue Water', rep: 300, at: [ 0, 800 ], r: 520, color: '#6a8bff',
		blurb: 'Deep water far offshore: the oval and the kite, built for 100 mph and more.' },
	{ id: 'northshore', name: 'North Shore', rep: 420, at: [ 0, - 1000 ], r: 650, color: '#ff3db4',
		blurb: 'The island’s wild side: the highest cliffs, the longest swell, the furthest from help.' },
	{ id: 'island', name: 'Round the Island', rep: 500, at: [ 0, - 380 ], r: 0, color: '#ffffff',
		blurb: 'The whole island in one lap: the Grand Prix, the marathons and the Island Masters.' },
];

export const REGION = Object.fromEntries( REGIONS.map( ( r ) => [ r.id, r ] ) );

export const SERIES_POINTS = [ 25, 18, 15, 12, 10, 8, 6, 4, 2, 1 ];

// rounds: [ track, laps, extra ] (extra: reverse, format, stops, sea, time)
const S = ( o ) => ( { field: 6, ai: 1, skill: 0.5, rep: 0, ...o, purse: o.purse.map( pay ) } );
export const SERIES = [
	S( { id: 'harbour-rec', name: 'Harbour Rec Series', region: 'harbour', class: 'pwc-rec', rep: 30, field: 6, ai: 0.9, skill: 0.45, first: 3500, purse: [ 12000, 7000, 4000 ], repBonus: [ 120, 70, 40 ],
		blurb: 'Four rounds round the bay against the same five locals. Points every race; the title at the end.',
		rounds: [ [ 'bay', 3 ], [ 'hairpins', 3 ], [ 'bay', 3, { reverse: true, time: 18.7 } ], [ 'hairpins', 3, { reverse: true } ] ] } ),
	S( { id: 'harbour-cls', name: 'Downeast Classic Series', region: 'harbour', class: 'classic', rep: 60, field: 4, ai: 1.2, skill: 0.55, first: 12000, purse: [ 40000, 24000, 14000 ], repBonus: [ 110, 60, 35 ],
		blurb: 'The working boats’ championship: three sprints and a long haul to finish.',
		rounds: [ [ 'bay', 2 ], [ 'points', 1 ], [ 'bay', 2, { reverse: true } ], [ 'bay', 5, { format: 'endurance', stops: 1, time: 6.9 } ] ] } ),
	S( { id: 'eastpoint-pro', name: 'East Point Pro Series', region: 'eastpoint', class: 'pwc-pro', rep: 120, field: 7, ai: 1.3, skill: 0.6, first: 13000, purse: [ 50000, 30000, 18000 ], repBonus: [ 160, 90, 50 ],
		blurb: 'The pro skis’ first championship: the stacks both ways, the headland dash and the hairpins.',
		rounds: [ [ 'stacks', 3 ], [ 'eastdash', 1 ], [ 'stacks', 3, { reverse: true } ], [ 'hairpins', 4 ] ] } ),
	S( { id: 'southcoast-rec', name: 'Reef Cup', region: 'southcoast', class: 'pwc-rec', rep: 160, field: 6, ai: 1.5, skill: 0.57, first: 5000, purse: [ 18000, 11000, 6500 ], repBonus: [ 150, 85, 45 ],
		blurb: 'The rec skis’ big one: the reef both ways, Twin Points, and an endurance finale.',
		rounds: [ [ 'reef', 3 ], [ 'points', 1 ], [ 'reef', 3, { reverse: true } ], [ 'points', 3, { format: 'endurance', stops: 1 } ] ] } ),
	S( { id: 'southcoast-sport', name: 'South Coast Sport Series', region: 'southcoast', class: 'sport', rep: 200, field: 6, ai: 1.6, skill: 0.64, first: 45000, purse: [ 160000, 95000, 55000 ], repBonus: [ 190, 105, 60 ],
		blurb: 'Sport boats on the south coast: big sweepers, tight reefs and an eight-lap enduro.',
		rounds: [ [ 'points', 2 ], [ 'reef', 3 ], [ 'points', 2, { reverse: true } ], [ 'reef', 8, { format: 'endurance', stops: 1 } ] ] } ),
	S( { id: 'west-pro', name: 'West Cliffs Pro Series', region: 'westcliffs', class: 'pwc-pro', rep: 260, field: 7, ai: 1.9, skill: 0.68, first: 17000, purse: [ 70000, 42000, 25000 ], repBonus: [ 200, 110, 60 ],
		blurb: 'Five rounds under the west cliffs, from the slalom to an enduro round the north-west passage.',
		rounds: [ [ 'west', 2 ], [ 'westdash', 1 ], [ 'nwpass', 2 ], [ 'west', 2, { reverse: true } ], [ 'nwpass', 5, { format: 'endurance', stops: 1 } ] ] } ),
	S( { id: 'eastcoast-sport', name: 'East Coast Sport Series', region: 'eastcoast', class: 'sport', rep: 340, field: 6, ai: 2.2, skill: 0.72, first: 55000, purse: [ 220000, 130000, 75000 ], repBonus: [ 230, 125, 70 ],
		blurb: 'The east cliffs and the cape: rough water, long straights and an endurance decider.',
		rounds: [ [ 'eastcoast', 2 ], [ 'cape', 2 ], [ 'eastdash', 1 ], [ 'eastcoast', 5, { format: 'endurance', stops: 1 } ] ] } ),
	S( { id: 'north-off', name: 'North Shore Offshore Series', region: 'northshore', class: 'offshore', rep: 380, field: 5, ai: 2.2, skill: 0.72, first: 260000, purse: [ 1000000, 600000, 350000 ], repBonus: [ 260, 140, 80 ],
		blurb: 'Offshore racing on the wild north shore, ending in a five-lap marathon on the circuit.',
		rounds: [ [ 'northdash', 1 ], [ 'northloop', 2 ], [ 'northloop', 2, { reverse: true } ], [ 'northloop', 5, { format: 'endurance', stops: 1 } ] ] } ),
	S( { id: 'bluewater-unl', name: 'Blue Water Unlimited Series', region: 'bluewater', class: 'unlimited', rep: 300, field: 4, ai: 2.3, skill: 0.74, first: 800000, purse: [ 3000000, 1800000, 1000000 ], repBonus: [ 300, 160, 90 ],
		blurb: 'The turbines’ championship, far offshore: the oval, the kite and a kite enduro.',
		rounds: [ [ 'oval', 3 ], [ 'kite', 3 ], [ 'oval', 3, { reverse: true } ], [ 'kite', 5, { format: 'endurance', stops: 1 } ] ] } ),
	S( { id: 'island-masters', name: 'Island Masters', region: 'island', class: 'pwc-pro', rep: 700, field: 7, ai: 2.8, skill: 0.82, first: 28000, purse: [ 150000, 90000, 50000 ], repBonus: [ 350, 180, 100 ],
		blurb: 'The best pro skis on the island, all the way round it: four regions and a round-the-island marathon.',
		rounds: [ [ 'gp', 1 ], [ 'points', 3 ], [ 'eastcoast', 2 ], [ 'northloop', 2 ], [ 'gp', 3, { format: 'endurance', stops: 2 } ] ] } ),
];

export const SERIES_BY_ID = Object.fromEntries( SERIES.map( ( s ) => [ s.id, s ] ) );

// each round as an event (raced only through its championship)
export const SERIES_EVENTS = [];
for ( const s of SERIES ) {

	s.events = s.rounds.map( ( [ track, laps, x = {} ], i ) => E( {
		id: `${ s.id }-r${ i + 1 }`, name: `${ s.name } · Round ${ i + 1 }`, class: s.class, track, laps, region: s.region,
		series: s.id, round: i, field: s.field, ai: s.ai + i * 0.15, skill: s.skill, prizes: ladder( s.first * ( x.format === 'endurance' ? 1.5 : 1 ), s.field ), ...x,
	} ) );
	SERIES_EVENTS.push( ...s.events );

}

export const ALL_EVENTS = [ ...EVENTS, ...SERIES_EVENTS ];
export const EVENT_BY_ID = Object.fromEntries( ALL_EVENTS.map( ( e ) => [ e.id, e ] ) );

export function regionEvents( id ) {

	return EVENTS.filter( ( e ) => e.region === id );

}

// a region is open at its rank, or once you've raced there (an older career keeps its places)
export function regionOpen( st, id ) {

	const r = REGION[ id ];
	if ( ! r ) return false;
	if ( st.rep >= r.rep ) return true;
	return ALL_EVENTS.some( ( e ) => e.region === id && st.events[ e.id ] );

}

// how much of a region you've won: event wins (a gold in a time trial), championship titles
export function regionProgress( st, id ) {

	const evs = regionEvents( id ), ser = SERIES.filter( ( s ) => s.region === id );
	let won = 0;
	for ( const e of evs ) {

		const r = st.events[ e.id ];
		if ( r && ( e.format === 'timetrial' ? r.medal === 1 : r.wins > 0 ) ) won ++;

	}

	const titles = ser.filter( ( s ) => ( st.trophies[ s.id ] || 9 ) === 1 ).length;
	const total = evs.length + ser.length;
	return { won, titles, total, frac: total ? ( won + titles ) / total : 0, events: evs.length, series: ser.length };

}

// a championship's field: named drivers who race every round (skills spread about the series')
export function seriesRoster( s, playerNumber = 7, rnd = Math.random ) {

	const n = s.field - 1;
	const names = AI_NAMES.filter( ( nm ) => ! [ 'Kai Moana', 'Zara Quinn', 'Hank Doucette' ].includes( nm ) ).sort( () => rnd() - 0.5 ).slice( 0, n );
	const pool = CLASS_FIELD[ s.class ] || [ 'sprite' ];
	const used = new Set( [ playerNumber ] );
	return names.map( ( name, i ) => {

		let number;
		do number = 2 + Math.floor( rnd() * 97 ); while ( used.has( number ) );
		used.add( number );
		// one favourite, a couple of quick ones, the rest of the field
		const spread = n > 1 ? 0.12 - 0.24 * i / ( n - 1 ) : 0;
		return { name, number, liv: i, skill: Math.max( 0.1, Math.min( 0.98, s.skill + spread ) ), vid: pool[ i % pool.length ] };

	} );

}

// the standings: [ { name, pts, you, best } ] best first (ties: more wins, then better places)
export function seriesStandings( prog ) {

	const rows = Object.entries( prog.points ).map( ( [ name, pts ] ) => ( { name, pts, you: name === '__you', places: prog.places[ name ] || [] } ) );
	const key = ( r ) => r.places.slice().sort( ( a, b ) => a - b );
	rows.sort( ( a, b ) => {

		if ( b.pts !== a.pts ) return b.pts - a.pts;
		const ka = key( a ), kb = key( b );
		for ( let i = 0; i < Math.max( ka.length, kb.length ); i ++ ) if ( ( ka[ i ] || 99 ) !== ( kb[ i ] || 99 ) ) return ( ka[ i ] || 99 ) - ( kb[ i ] || 99 );
		return 0;

	} );
	return rows;

}

// ---------------------------------------------------------------- sponsors
// goals (a share of the event's winning prize, per race): win, podium, finish (the top half), clean (no
// gates missed), endurance (the top half of an endurance race), lap (a lap record). target: a tally over
// the contract (wins, podiums, clean, endurance) and the bonus for reaching it.
export const SPONSORS = [
	{ id: 'saltspray', name: 'Salt & Spray Surf Co.', color: '#3de0ff', rep: 0, races: 6, sign: 1500,
		goals: { podium: 0.25, win: 0.25 }, target: { podiums: 2, bonus: 4500 },
		zone: 'harbour', ride: { km: 120, speeds: [ [ 35, 1500 ], [ 50, 3000 ] ], every: 2000 },
		blurb: 'The surf shop on the harbour front. They like seeing their stickers on the podium.' },
	{ id: 'harbourfuel', name: 'Harbour Marine Fuel', color: '#ffb020', rep: 100, races: 8, sign: 4000,
		goals: { finish: 0.06, endurance: 0.4 }, target: { endurance: 2, bonus: 12000 },
		zone: 'eastpoint', ride: { km: 200, speeds: [ [ 45, 3000 ], [ 60, 6000 ] ], every: 4000 },
		blurb: 'Fuel dock on the pier. Long races sell fuel: they pay big for endurance results.' },
	{ id: 'kestrel', name: 'Kestrel Watercraft', color: '#7affc9', rep: 250, races: 8, sign: 9000, classes: [ 'pwc-rec', 'pwc-pro' ],
		goals: { win: 0.45, clean: 0.12 }, target: { wins: 3, bonus: 30000 },
		zone: 'southcoast', ride: { km: 350, speeds: [ [ 55, 5000 ], [ 65, 10000 ] ], every: 6000 },
		blurb: 'The ski maker’s factory team money: jet ski races only, and they want wins.' },
	{ id: 'riptide', name: 'Riptide Energy', color: '#ff3db4', rep: 500, races: 10, sign: 18000,
		goals: { podium: 0.3, lap: 0.2 }, target: { podiums: 5, bonus: 60000 },
		zone: 'westcliffs', ride: { km: 600, speeds: [ [ 60, 8000 ], [ 80, 16000 ] ], every: 8000 },
		blurb: 'An energy drink with a racing budget: podiums and lap records on camera.' },
	{ id: 'stratos', name: 'Stratos Performance Boats', color: '#ff8a00', rep: 500, races: 8, sign: 45000, classes: [ 'sport', 'offshore' ],
		goals: { win: 0.5, clean: 0.1 }, target: { wins: 3, bonus: 180000 },
		zone: 'eastcoast', ride: { km: 1200, speeds: [ [ 70, 15000 ], [ 100, 40000 ] ], every: 15000 },
		blurb: 'The boat builder’s race programme: sport and offshore boats, wins first.' },
	{ id: 'bluewaterins', name: 'Blue Water Insurance', color: '#6a8bff', rep: 900, races: 10, sign: 75000,
		goals: { clean: 0.25, endurance: 0.35 }, target: { clean: 6, bonus: 300000 },
		zone: 'bluewater', ride: { km: 2000, speeds: [ [ 80, 25000 ], [ 120, 60000 ] ], every: 25000 },
		blurb: 'They insure the fleet. Clean, careful, long races are what they pay for.' },
	{ id: 'thunderoil', name: 'Thunder Oil', color: '#ffd23f', rep: 1500, races: 12, sign: 225000,
		goals: { win: 0.5, podium: 0.2 }, target: { wins: 5, bonus: 900000 },
		zone: 'northshore', ride: { km: 4000, speeds: [ [ 100, 60000 ], [ 150, 150000 ] ], every: 50000 },
		blurb: 'The biggest money on the island, for the biggest names. Win, and keep winning.' },
];

export const SPONSOR_BY_ID = Object.fromEntries( SPONSORS.map( ( s ) => [ s.id, s ] ) );

export const GOAL_TEXT = {
	win: 'a win', podium: 'a podium', finish: 'a top-half finish', clean: 'a clean race (no gates missed)',
	endurance: 'a top-half endurance finish', lap: 'a lap record',
};
// riding in a sponsor's zone: pay for every km (above 8 mph), a bonus every 5 km, and the speed bonuses
export const RIDE_EVERY_KM = 5;
export const RIDE_MIN_MPH = 8;

// the zone a sponsor pays in: { id, name, x, z, r, color }
export function sponsorZone( sp ) {

	const g = sp && REGION[ sp.zone ];
	return g ? { id: g.id, name: g.name, x: g.at[ 0 ], z: g.at[ 1 ], r: g.r, color: sp.color } : null;

}

export const TARGET_TEXT = { wins: 'wins', podiums: 'podiums', clean: 'clean races', endurance: 'endurance finishes' };

export function sponsorCovers( sp, cls ) {

	return ! sp.classes || sp.classes.includes( cls );

}

export function sponsorClasses( sp ) {

	return sp.classes ? sp.classes.map( ( c ) => CLASSES[ c ].name ).join( ' & ' ) : 'every class';

}
