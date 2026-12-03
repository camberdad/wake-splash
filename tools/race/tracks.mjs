// Checks every race course against the island: water depth along the line and at the buoys, the pier,
// lengths; draws them on the depth map. node tools/race/tracks.mjs out.png [trackId]
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { TerrainData } from '../../src/world/TerrainData.js';
import { TRACKS, TRACK_ORDER } from '../../src/race/Tracks.js';
import { CoursePath } from '../../src/race/Course.js';

const out = process.argv[ 2 ] || 'tracks.png';
const only = process.argv[ 3 ];
const td = new TerrainData();
const depth = ( x, z ) => - td.heightAt( x, z );
const PIER = { x0: 48, x1: 62, z0: - 70, z1: 47 };
let bad = 0;
const paths = {};
for ( const id of TRACK_ORDER ) {

	if ( only && id !== only ) continue;
	const t = TRACKS[ id ];
	const c = new CoursePath( t, td );
	paths[ id ] = c;
	// the reversed layout too (same water, other way round: its gates must also be in the water)
	if ( t.loop !== false ) for ( const g of new CoursePath( t, td, { reverse: true } ).gates ) if ( Math.min( depth( g.left.x, g.left.z ), depth( g.right.x, g.right.z ) ) < 1.5 ) { console.log( `FAIL ${ id } reversed: a buoy in ${ Math.min( depth( g.left.x, g.left.z ), depth( g.right.x, g.right.z ) ).toFixed( 1 ) } m at ${ Math.round( g.x ) },${ Math.round( g.z ) }` ); bad ++; }
	let minC = Infinity, minE = Infinity, at = null, pier = false, minR = Infinity;
	for ( let s = 0; s < c.length; s += 4 ) {

		const p = c.at( s );
		const d0 = depth( p.x, p.z );
		const dl = depth( p.x + p.nx * t.width / 2, p.z + p.nz * t.width / 2 ), dr = depth( p.x - p.nx * t.width / 2, p.z - p.nz * t.width / 2 );
		if ( d0 < minC ) { minC = d0; at = [ Math.round( p.x ), Math.round( p.z ) ]; }
		minE = Math.min( minE, dl, dr );
		if ( p.x > PIER.x0 - 15 && p.x < PIER.x1 + 15 && p.z < PIER.z1 + 15 && p.z > PIER.z0 - 15 ) pier = true;
		if ( Math.abs( p.k ) > 1e-4 ) minR = Math.min( minR, 1 / Math.abs( p.k ) );

	}

	let gmin = Infinity;
	for ( const g of c.gates ) gmin = Math.min( gmin, depth( g.left.x, g.left.z ), depth( g.right.x, g.right.z ) );
	const ok = minC >= t.minDepth && gmin >= 1.5 && ! pier;
	if ( ! ok ) bad ++;
	console.log( `${ ok ? 'ok  ' : 'FAIL' } ${ id.padEnd( 7 ) } length ${ Math.round( c.length ) } m, ${ c.gates.length } gates, min depth on line ${ minC.toFixed( 1 ) } m at ${ at }, edges ${ minE.toFixed( 1 ) } m, buoys ${ gmin.toFixed( 1 ) } m, tightest radius ${ Math.round( minR ) } m${ pier ? ' NEAR PIER' : '' }` );
	if ( t.coast ) console.log( '  coast points:', JSON.stringify( c.control ) );

}

// ---- map
const X0 = - 1100, Z0 = - 1100, X1 = 1100, Z1 = 1150, W = 900;
const H = Math.round( W * ( Z1 - Z0 ) / ( X1 - X0 ) ), mpp = ( X1 - X0 ) / W;
const img = Buffer.alloc( W * H * 3 );
for ( let j = 0; j < H; j ++ ) for ( let i = 0; i < W; i ++ ) {

	const x = X0 + ( i + 0.5 ) * mpp, z = Z0 + ( j + 0.5 ) * mpp;
	const h = td.heightAt( x, z );
	let r, g, b;
	if ( h > 0 ) { r = 80; g = 130; b = 70; } else {

		const k = Math.min( 1, - h / 30 );
		r = 140 * ( 1 - k ) + 15; g = 210 * ( 1 - k ) + 45; b = 220 * ( 1 - k * 0.6 ) + 30;
		if ( - h < 3 ) { r = 200; g = 230; b = 200; }

	}

	const o = ( j * W + i ) * 3;
	img[ o ] = r; img[ o + 1 ] = g; img[ o + 2 ] = b;

}

const COL = { bay: [ 255, 60, 60 ], points: [ 255, 160, 0 ], west: [ 200, 0, 255 ], oval: [ 255, 255, 0 ], gp: [ 255, 255, 255 ], drag: [ 0, 0, 0 ], hairpins: [ 255, 120, 200 ], stacks: [ 0, 255, 120 ], eastcoast: [ 0, 200, 255 ], kite: [ 255, 230, 120 ], westdash: [ 140, 255, 0 ], eastdash: [ 255, 80, 0 ], northdash: [ 120, 120, 255 ], reef: [ 255, 0, 160 ], nwpass: [ 0, 255, 255 ], cape: [ 255, 140, 90 ], northloop: [ 180, 255, 180 ] };
const plot = ( x, z, c, r = 0 ) => {

	const i0 = Math.round( ( x - X0 ) / mpp ), j0 = Math.round( ( z - Z0 ) / mpp );
	for ( let dj = - r; dj <= r; dj ++ ) for ( let di = - r; di <= r; di ++ ) {

		const i = i0 + di, j = j0 + dj;
		if ( i < 0 || j < 0 || i >= W || j >= H ) continue;
		const o = ( j * W + i ) * 3;
		img[ o ] = c[ 0 ]; img[ o + 1 ] = c[ 1 ]; img[ o + 2 ] = c[ 2 ];

	}

};

for ( const [ id, c ] of Object.entries( paths ) ) {

	for ( let s = 0; s < c.length; s += 1 ) {

		const p = c.at( s );
		plot( p.x, p.z, COL[ id ] );

	}

	for ( const g of c.gates ) {

		plot( g.left.x, g.left.z, [ 255, 0, 0 ], 1 );
		plot( g.right.x, g.right.z, [ 255, 220, 0 ], 1 );

	}

	plot( c.gates[ 0 ].x, c.gates[ 0 ].z, [ 0, 0, 0 ], 3 );

}

// pier
for ( let z = - 64; z < 40; z += 2 ) plot( 55, z, [ 120, 80, 40 ], 1 );

const crcT = new Int32Array( 256 ).map( ( _, n ) => { let c = n; for ( let k = 0; k < 8; k ++ ) c = c & 1 ? 0xedb88320 ^ ( c >>> 1 ) : c >>> 1; return c; } );
const crc = ( buf ) => { let c = - 1; for ( const b of buf ) c = crcT[ ( c ^ b ) & 255 ] ^ ( c >>> 8 ); return ( c ^ - 1 ) >>> 0; };
const chunk = ( type, data ) => { const len = Buffer.alloc( 4 ); len.writeUInt32BE( data.length ); const t2 = Buffer.concat( [ Buffer.from( type ), data ] ); const c = Buffer.alloc( 4 ); c.writeUInt32BE( crc( t2 ) ); return Buffer.concat( [ len, t2, c ] ); };
const raw = Buffer.alloc( ( W * 3 + 1 ) * H );
for ( let j = 0; j < H; j ++ ) img.copy( raw, j * ( W * 3 + 1 ) + 1, j * W * 3, ( j + 1 ) * W * 3 );
const ihdr = Buffer.alloc( 13 ); ihdr.writeUInt32BE( W, 0 ); ihdr.writeUInt32BE( H, 4 ); ihdr[ 8 ] = 8; ihdr[ 9 ] = 2;
writeFileSync( out, Buffer.concat( [ Buffer.from( [ 137, 80, 78, 71, 13, 10, 26, 10 ] ), chunk( 'IHDR', ihdr ), chunk( 'IDAT', deflateSync( raw ) ), chunk( 'IEND', Buffer.alloc( 0 ) ) ] ) );
process.exitCode = bad ? 1 : 0;
