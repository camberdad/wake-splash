// Every craft sits level at rest on flat water and comes back upright after a knock (a stand-up's
// high rider used to roll it onto its side in the showroom)
let fails = 0;
import { Group, Vector3 } from '../src/engine/index.js';
import { VEHICLES, VEHICLE_ORDER } from '../src/race/Vehicles.js';
import { craftLines } from '../src/race/craft/CraftFactory.js';
import { CraftController } from '../src/race/CraftController.js';
import { craftStats } from '../src/race/Upgrades.js';

for ( const id of process.argv[ 2 ] ? process.argv[ 2 ].split( ',' ) : VEHICLE_ORDER ) {

	const q = { cpu: new Float32Array( 512 ), inputs: new Float32Array( 512 ), cpuValid: true, version: 0, resultTime: 0, latency: 0, n: 1, allocate( nm, n ) { const s = this.n; this.n += n; return s; }, setPoint( i, x, z ) { this.inputs[ i * 4 ] = x; this.inputs[ i * 4 + 1 ] = z; } };
	q.resultInputs = q.inputs;
	const lines = craftLines( id );
	const c = new CraftController( { model: { group: new Group(), propeller: new Vector3( 0, lines.keelY( 0 ), lines.zAft ), rudder: new Vector3() }, query: q, terrain: { heightAt: () => - 50 }, colliders: null } );
	c.setCraft( VEHICLES[ id ], lines, craftStats( id ) );
	c.driven = true; c.hold = true; c.moored = true;
	c.place( 0, 0, 0 );
	// a small disturbance, as a wave would give it
	c.angular.set( 0, 0, 0.6 );
	let t = 0, maxRoll = 0;
	for ( let i = 0; i < 60 * 12; i ++ ) {

		c.setInput( 0, 0, 1 / 60 );
		q.version ++; q.resultTime = t; c.queueQueries(); c.update( 1 / 60 ); t += 1 / 60;
		const up = new Vector3( 0, 1, 0 ).applyQuaternion( c.quaternion );
		if ( t > 6 ) maxRoll = Math.max( maxRoll, Math.abs( Math.atan2( up.x, up.y ) ) );

	}

	const up = new Vector3( 0, 1, 0 ).applyQuaternion( c.quaternion );
	const roll = Math.abs( Math.atan2( up.x, up.y ) * 57.3 ), pitch = Math.abs( Math.atan2( - up.z, up.y ) * 57.3 );
	const good = roll < 3 && pitch < 6;
	if ( ! good ) fails ++;
	console.log( `${ good ? 'ok  ' : 'FAIL' } ${ id.padEnd( 11 ) } roll ${ ( Math.atan2( up.x, up.y ) * 57.3 ).toFixed( 1 ).padStart( 6 ) } deg  pitch ${ ( Math.atan2( - up.z, up.y ) * 57.3 ).toFixed( 1 ).padStart( 6 ) } deg  late max roll ${ ( maxRoll * 57.3 ).toFixed( 1 ) }` );

}

process.exit( fails ? 1 : 0 );
