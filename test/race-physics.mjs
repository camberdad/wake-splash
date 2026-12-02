// Flat-water trials of every craft's physics (no GPU: a mock water query at sea level).
//   top speed, 0-30 mph, 0-60 mph, the turning circle at speed, the jet's off-throttle steering
import { Group, Vector3 } from '../src/engine/index.js';
import { VEHICLES, VEHICLE_ORDER } from '../src/race/Vehicles.js';
import { craftLines } from '../src/race/craft/CraftFactory.js';
import { CraftController } from '../src/race/CraftController.js';
import { craftStats, defaultUpgrades } from '../src/race/Upgrades.js';

class MockQuery {

	constructor() { this.cpu = new Float32Array( 128 * 4 ); this.inputs = new Float32Array( 128 * 4 ); this.resultInputs = this.inputs; this.cpuValid = true; this.version = 0; this.resultTime = 0; this.latency = 0; this.n = 1; }
	allocate( name, n ) { const s = this.n; this.n += n; return s; }
	setPoint( i, x, z ) { this.inputs[ i * 4 ] = x; this.inputs[ i * 4 + 1 ] = z; }
	tick( t ) { this.version ++; this.resultTime = t; }

}

const terrain = { heightAt: () => - 50 };
const MPH = 0.44704;
const only = process.argv[ 2 ];
const ids = only ? only.split( ',' ) : VEHICLE_ORDER;

function makeCraft( id, ups = defaultUpgrades() ) {

	const q = new MockQuery();
	const lines = craftLines( id );
	const model = { group: new Group(), propeller: new Vector3( 0, lines.keelY( 0 ) + ( VEHICLES[ id ].propulsion === 'jet' ? 0.1 : - 0.15 ), lines.zAft - 0.1 ), rudder: new Vector3( 0, 0, lines.zAft ) };
	const c = new CraftController( { model, query: q, terrain, colliders: null } );
	c.setCraft( VEHICLES[ id ], lines, craftStats( id, ups ) );
	c.driven = true;
	c.place( 0, 0, 0 );
	return { c, q };

}

function run( c, q, secs, fn ) {

	const dt = 1 / 60;
	let t = 0;
	for ( let i = 0; i < secs * 60; i ++ ) {

		fn( t, c );
		q.tick( t );
		c.queueQueries();
		c.update( dt );
		t += dt;

	}

}

for ( const id of ids ) {

	const def = VEHICLES[ id ];
	let { c, q } = makeCraft( id );
	run( c, q, 1, () => c.setInput( 0, 0, 1 / 60 ) ); // settle
	const y0 = c.position.y;
	let t30 = null, t60 = null, tt = 0;
	let maxSpd = 0;
	run( c, q, 40, ( t ) => {

		c.setInput( 1, 0, 1 / 60 );
		const v = c.velocity.length() / MPH;
		if ( t30 === null && v >= 30 ) t30 = t;
		if ( t60 === null && v >= 60 ) t60 = t;
		maxSpd = Math.max( maxSpd, v );
		tt = t;

	} );
	const top = c.velocity.length() / MPH;
	const imm = c.immersion, ride = c.position.y;
	// turning at top speed: full lock for 6 s, measure the radius from the heading change
	const course = () => Math.atan2( c.velocity.x, c.velocity.z );
	let ang = 0, prev = course(), spd = 0, n = 0, slip = 0;
	run( c, q, 6, ( t ) => {

		c.setInput( 1, 1, 1 / 60 );
		const y = course();
		let d = y - prev; d = Math.atan2( Math.sin( d ), Math.cos( d ) );
		if ( t > 2 ) {

			ang += d; spd += c.velocity.length(); n ++;
			let sl = c.getYaw() - y; sl = Math.atan2( Math.sin( sl ), Math.cos( sl ) );
			slip += Math.abs( sl );

		}

		prev = y;

	} );
	const r = ang !== 0 ? ( spd / n ) * ( 4 * 1 ) / Math.abs( ang ) : Infinity;
	const turnSpeed = spd / n / MPH;
	const g = ( spd / n ) ** 2 / r / 9.81;
	// off throttle steering at speed (jet): coast with full lock
	( { c, q } = makeCraft( id ) );
	run( c, q, 15, () => c.setInput( 1, 0, 1 / 60 ) );
	let a2 = 0; prev = c.getYaw();
	run( c, q, 2, () => {

		c.setInput( 0, 1, 1 / 60 );
		const y = c.getYaw(); let d = y - prev; d = Math.atan2( Math.sin( d ), Math.cos( d ) ); a2 += d; prev = y;

	} );
	console.log( `${ id.padEnd( 11 ) } top ${ top.toFixed( 1 ).padStart( 5 ) } mph (spec ${ def.topSpeed }, max ${ maxSpd.toFixed( 1 ) })  0-30 ${ t30 !== null ? t30.toFixed( 1 ) + 's' : '  -  ' }  0-60 ${ t60 !== null ? t60.toFixed( 1 ) + 's' : '  -  ' }  rest y ${ y0.toFixed( 2 ) } planing y ${ ride.toFixed( 2 ) } imm ${ imm.toFixed( 2 ) }  turn @${ turnSpeed.toFixed( 0 ) }mph r ${ r.toFixed( 0 ) } m ${ g.toFixed( 2 ) } g slip ${ ( slip / n * 180 / Math.PI ).toFixed( 0 ) } deg  coast-steer ${ ( a2 * 180 / Math.PI ).toFixed( 0 ) } deg/2s` );

}

// upgrades: fully built Riptide
{

	const ups = { engine: 4, propulsion: 3, hull: 3, steering: 2, nitrous: 0 };
	const { c, q } = makeCraft( 'riptide', ups );
	run( c, q, 40, () => c.setInput( 1, 0, 1 / 60 ) );
	console.log( `riptide maxed: top ${ ( c.velocity.length() / MPH ).toFixed( 1 ) } mph (est ${ craftStats( 'riptide', ups ).topMph.toFixed( 1 ) })` );

}

// the turbo: more top speed once it spools, boost that builds after a lag, the blow-off valve on a lift
{

	const top = ( ups ) => {

		const { c, q } = makeCraft( 'bass', ups );
		let boostAt1s = 0;
		run( c, q, 45, ( t ) => {

			c.setInput( 1, 0, 1 / 60 );
			if ( t < 1 ) boostAt1s = c.turbo;

		} );
		const v = c.velocity.length() / MPH, boost = c.turbo;
		const n0 = c.bovCount;
		run( c, q, 0.5, () => c.setInput( 0, 0, 1 / 60 ) ); // lift
		return { v, boost, boostAt1s, bov: c.bovCount - n0, after: c.turbo };

	};

	const stock = top( defaultUpgrades() ), tt = top( { ...defaultUpgrades(), turbo: 3 } );
	const ok = tt.v > stock.v + 3 && tt.boost > 0.9 && tt.boostAt1s < 0.75 && tt.bov === 1 && tt.after < 0.1 && stock.bov === 0;
	console.log( `${ ok ? 'ok  ' : 'FAIL' } bass turbo: top ${ stock.v.toFixed( 1 ) } -> ${ tt.v.toFixed( 1 ) } mph (est ${ craftStats( 'bass', { ...defaultUpgrades(), turbo: 3 } ).topMph.toFixed( 1 ) }), boost ${ tt.boostAt1s.toFixed( 2 ) } at 1 s -> ${ tt.boost.toFixed( 2 ) }, blow-off on lift ${ tt.bov }, boost after ${ tt.after.toFixed( 2 ) }` );
	if ( ! ok ) process.exitCode = 1;
	const tl = craftStats( 'thunder', { ...defaultUpgrades(), turbo: 3 } ).turbo.lv;
	console.log( `${ tl === 0 ? 'ok  ' : 'FAIL' } a turbine takes no turbo` );
	if ( tl !== 0 ) process.exitCode = 1;

}
