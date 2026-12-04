// The career round the island: every event and championship round is raceable (its course, region and
// class exist; no entry fees), the regions open in order, the pit pontoon of every endurance course is in
// deep water clear of the gates, the tank takes the stops it says, and the AI pit and finish.
import { Vector3 } from '../src/engine/index.js';
import { TerrainData } from '../src/world/TerrainData.js';
import { TRACKS } from '../src/race/Tracks.js';
import { CoursePath } from '../src/race/Course.js';
import { CLASSES } from '../src/race/Vehicles.js';
import { EVENTS, FORMATS, CLASS_FIELD } from '../src/race/Events.js';
import { REGIONS, REGION, SERIES, SERIES_EVENTS, ALL_EVENTS, SPONSORS, regionOpen, seriesRoster } from '../src/race/Career.js';
import { AIRacer } from '../src/race/AIRacer.js';
import { DOCKS, CARGO, makeOffers, jobPay, DOCK_R } from '../src/race/Deliveries.js';
import { VEHICLES, VEHICLE_ORDER } from '../src/race/Vehicles.js';
import { sponsorZone } from '../src/race/Career.js';
import { craftLines } from '../src/race/craft/CraftFactory.js';
import { defaultUpgrades } from '../src/race/Upgrades.js';

let fails = 0;
const ok = ( c, m ) => { if ( ! c ) fails ++; console.log( ( c ? 'ok   ' : 'FAIL ' ) + m ); };
const td = new TerrainData();

const ids = new Set();
let bad = [];
for ( const e of ALL_EVENTS ) {

	if ( ids.has( e.id ) ) bad.push( e.id + ' (duplicate)' );
	ids.add( e.id );
	if ( ! TRACKS[ e.track ] || ! REGION[ e.region ] || ! CLASSES[ e.class ] || ! FORMATS[ e.format ] || 'entry' in e ) bad.push( e.id );
	if ( ! e.prizes.length || e.prizes.some( ( p ) => ! ( p > 0 ) ) ) bad.push( e.id + ' (prizes)' );
	if ( e.format === 'endurance' && ( TRACKS[ e.track ].loop === false || ! ( e.stops >= 1 ) ) ) bad.push( e.id + ' (endurance)' );

}

ok( ! bad.length, `${ EVENTS.length } events and ${ SERIES_EVENTS.length } championship rounds: courses, regions, classes, prizes, no entry fees${ bad.length ? ' ' + bad.join( ', ' ) : '' }` );
for ( const r of REGIONS ) {

	const evs = EVENTS.filter( ( e ) => e.region === r.id );
	const classes = new Set( evs.map( ( e ) => e.class ) );
	ok( evs.length >= 6 && classes.size >= 3, `${ r.name }: ${ evs.length } events, ${ classes.size } classes, ${ SERIES.filter( ( s ) => s.region === r.id ).length } championship(s), ${ evs.filter( ( e ) => e.format === 'endurance' ).length } endurance` );

}

ok( SERIES.every( ( s ) => s.rounds.length >= 4 && CLASS_FIELD[ s.class ] && s.purse.length === 3 ), `${ SERIES.length } championships of 4-5 rounds` );
const roster = seriesRoster( SERIES[ 0 ], 7 );
ok( roster.length === SERIES[ 0 ].field - 1 && new Set( roster.map( ( r ) => r.name ) ).size === roster.length && roster.every( ( r ) => r.number !== 7 ), 'a championship field: distinct names and numbers, not yours' );
const fresh = { rep: 0, events: {} };
ok( regionOpen( fresh, 'harbour' ) && ! regionOpen( fresh, 'northshore' ) && regionOpen( { rep: 0, events: { 'off-north': {} } }, 'northshore' ), 'regions open by rank, or where you have raced' );
ok( SPONSORS.every( ( s ) => s.races > 0 && Object.keys( s.target ).length === 2 ), `${ SPONSORS.length } sponsors` );

// the pit pontoon and the tank on every endurance course (both ways round)
const endu = ALL_EVENTS.filter( ( e ) => e.format === 'endurance' );
const seen = new Set();
for ( const e of endu ) {

	const key = e.track + ( e.reverse ? '@r' : '' ) + e.laps + ':' + e.stops;
	if ( seen.has( key ) ) continue;
	seen.add( key );
	const path = new CoursePath( TRACKS[ e.track ], td, { reverse: !! e.reverse } );
	const pit = path.pitBox( td );
	const clear = Math.min( ...path.gates.map( ( g ) => Math.hypot( g.left.x - pit.x, g.left.z - pit.z ) ), ...path.gates.map( ( g ) => Math.hypot( g.right.x - pit.x, g.right.z - pit.z ) ) );
	const T = path.enduranceTank( e.laps, e.stops, pit.s );
	const T1 = e.stops > 1 ? path.enduranceTank( e.laps, e.stops - 1, pit.s, 1 ) : e.laps * path.length + 40;
	ok( pit.depth >= 3.5 && clear > 8 && T < T1, `${ e.track }${ e.reverse ? ' (rev)' : '' } ${ e.laps } laps: pit in ${ pit.depth.toFixed( 1 ) } m, ${ clear.toFixed( 0 ) } m from a buoy; tank ${ ( T / path.length ).toFixed( 2 ) } laps for ${ e.stops } stop(s)` );

}

// the AI round an endurance race: it pits the stops, and finishes
const any = new Proxy( function () {}, { get: ( t, k ) => k === Symbol.toPrimitive ? () => 0 : any, set: () => true, apply: () => any } );
for ( const [ eid, vid ] of [ [ 'rec-end', 'sprite' ], [ 'unl-oval-end', 'supercat' ] ] ) {

	const ev = EVENTS.find( ( e ) => e.id === eid );
	const path = new CoursePath( TRACKS[ ev.track ], td );
	const pit = path.pitBox( td ), tank = path.enduranceTank( ev.laps, ev.stops, pit.s );
	const E = { pit, tank, refuel: tank / 7, wear: 0.5 / ( ev.laps * path.length ), laps: ev.laps, L: path.length };
	const a = Object.create( AIRacer.prototype );
	Object.assign( a, { index: 0, isPlayer: false, material: any, visual: any, query: null, slot: - 1, h: new Float32Array( 4 ), pos: new Vector3(), vel: new Vector3() } );
	a.quaternion = { copy() {} };
	a.setup( { id: vid, upgrades: defaultUpgrades(), livery: {}, name: 'a', number: 1, skill: 0.6, asset: { lines: craftLines( vid ), livery: {} } } );
	a.place( path.grid( 1 )[ 0 ], path );
	a.fuel = a.tank = tank;
	let t = 0, dry = 0;
	while ( t < 1200 && a.progress < ev.laps * path.length ) {

		a.update( 1 / 30, { path, go: true, time: t, racers: [ a ], rubber: 1, endurance: E, terrain: td } );
		if ( a.fuel <= 0 ) dry += 1 / 30;
		t += 1 / 30;

	}

	ok( a.progress >= ev.laps * path.length && a.pits === ev.stops && dry === 0, `AI in ${ ev.name }: ${ ( t / 60 ).toFixed( 1 ) } min, ${ a.pits } stop(s) (planned ${ ev.stops }), never dry` );

}

// v1.6: the delivery docks sit in open water with room to pull up; the jobs pay sensibly
for ( const d of DOCKS ) {

	let mn = Infinity;
	for ( let a = 0; a < 24; a ++ ) mn = Math.min( mn, - td.heightAt( d.x + Math.sin( a / 24 * 6.283 ) * DOCK_R * 0.6, d.z + Math.cos( a / 24 * 6.283 ) * DOCK_R * 0.6 ) );
	ok( - td.heightAt( d.x, d.z ) >= 2.5 && mn >= 1, `dock ${ d.name }: ${ ( - td.heightAt( d.x, d.z ) ).toFixed( 1 ) } m deep, ${ mn.toFixed( 1 ) } m at the zone's edge` );

}

{

	let bad = 0, n = 0;
	for ( const d of DOCKS ) for ( let k = 0; k < 20; k ++ ) for ( const [ i, o ] of makeOffers( d.id ).entries() ) {

		n ++;
		if ( o.to === d.id || ! ( o.base > 0 ) || ! ( o.limit > 30 ) || ( i === 0 && o.size !== 1 ) || ! CARGO.find( ( c ) => c.id === o.cargo ) ) bad ++;

	}

	ok( bad === 0, `${ n } job offers: elsewhere, paid, timed, the first fits any craft` );
	const j = { ...makeOffers( 'harbour' )[ 0 ], fragile: true };
	const fast = jobPay( j, j.limit * 0.5 ).pay, onTime = jobPay( j, j.limit ).pay, late = jobPay( j, j.limit * 1.5 ).pay, broken = jobPay( j, j.limit * 0.5, 0.5 ).pay;
	ok( fast > onTime && onTime > late && late > 0 && Math.abs( broken - fast / 2 ) <= 10, `job pay: fast $${ fast } > on time $${ onTime } > late $${ late }; half-smashed cargo $${ broken }` );

}

ok( VEHICLE_ORDER.every( ( id ) => VEHICLES[ id ].cargo >= 1 && VEHICLES[ id ].tough > 0 ), 'every craft has cargo slots and a toughness' );
ok( VEHICLE_ORDER.length === 23 && VEHICLE_ORDER.every( ( v ) => VEHICLES[ v ] ) && Object.values( CLASS_FIELD ).flat().every( ( v ) => VEHICLES[ v ] ), '23 craft; every AI field craft exists' );

// sponsor zones: mostly water, round their region
for ( const sp of SPONSORS ) {

	const z = sponsorZone( sp );
	let wet = 0, n = 0;
	for ( let i = 0; i < 400; i ++ ) {

		const r = z.r * Math.sqrt( ( i + 0.5 ) / 400 ), a = i * 2.39996;
		n ++;
		if ( td.heightAt( z.x + Math.sin( a ) * r, z.z + Math.cos( a ) * r ) < - 1 ) wet ++;

	}

	ok( z && z.r > 0 && wet / n > 0.4, `${ sp.name }: zone ${ z.name } (${ z.r } m), ${ Math.round( wet / n * 100 ) }% water` );

}

process.exit( fails ? 1 : 0 );
