// Builds every procedural race craft (no GPU): geometry sanity, flotation, triangle counts.
import { VEHICLES, VEHICLE_ORDER } from '../src/race/Vehicles.js';
import { buildCraftAsset, craftLines } from '../src/race/craft/CraftFactory.js';

let fails = 0;
for ( const id of VEHICLE_ORDER ) {

	const def = VEHICLES[ id ];
	if ( def.model ) continue;
	try {

		const t0 = Date.now();
		const a = await buildCraftAsset( id );
		const g = a.body;
		g.computeBoundingBox();
		const bb = g.boundingBox;
		const tris = g.index.count / 3;
		const L = a.lines;
		const bad = [ ...g.attributes.position.array ].some( ( v ) => ! Number.isFinite( v ) ) || [ ...g.attributes.normal.array ].some( ( v ) => ! Number.isFinite( v ) );
		const riders = a.riders.map( ( r ) => ( r.upper.index.count + r.lower.index.count ) / 3 ).join( '+' );
		const parts = Object.keys( a.parts ).join( ',' );
		console.log( `${ bad ? 'FAIL' : 'ok  ' } ${ id.padEnd( 10 ) } ${ ( Date.now() - t0 + '' ).padStart( 4 ) } ms  tris ${ tris }  riders ${ riders }  glass ${ a.glassGeo ? a.glassGeo.index.count / 3 : 0 }  parts [${ parts }]  bbox x ${ bb.min.x.toFixed( 2 ) }..${ bb.max.x.toFixed( 2 ) } y ${ bb.min.y.toFixed( 2 ) }..${ bb.max.y.toFixed( 2 ) } z ${ bb.min.z.toFixed( 2 ) }..${ bb.max.z.toFixed( 2 ) }  draft ${ ( - L.keelY( 0.2 ) ).toFixed( 2 ) } wl ${ L.wlStart.toFixed( 2 ) }..${ L.wlEnd.toFixed( 2 ) } freeboard ${ L.sheerY( 0.3 ).toFixed( 2 ) } hullVol ${ a.hullVolume ? 'yes' : 'no' }` );
		if ( bad ) fails ++;

	} catch ( e ) {

		fails ++;
		console.log( 'FAIL', id, e.stack.split( '\n' ).slice( 0, 4 ).join( '\n' ) );

	}

}

for ( const id of VEHICLE_ORDER ) {

	const L = craftLines( id );
	const S = L.buildHullSamples();
	let v = 0;
	for ( const s of S ) v += s.area * Math.max( 0, - s.position.y );
	console.log( `lines ${ id.padEnd( 11 ) } mass ${ VEHICLES[ id ].mass } -> samples float ${ ( v * 1025 ).toFixed( 0 ) } kg, cob z ${ L.centerOfBuoyancy.z.toFixed( 2 ) }, wp area ${ L.waterplaneArea.toFixed( 2 ) }` );

}

process.exit( fails ? 1 : 0 );
