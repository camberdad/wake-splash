// Renders the island's depth map to a PNG (for laying out race courses).
// node tools/race/depthmap.mjs out.png [x0 z0 x1 z1 px]
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { TerrainData } from '../../src/world/TerrainData.js';

const out = process.argv[ 2 ] || 'depth.png';
const [ X0, Z0, X1, Z1, PX ] = ( process.argv.slice( 3 ).length ? process.argv.slice( 3 ) : [ - 1024, - 1024, 1024, 1024, 768 ] ).map( Number );
const t0 = Date.now();
const td = new TerrainData();
console.log( 'terrain', Date.now() - t0, 'ms' );
const W = PX, H = Math.round( PX * ( Z1 - Z0 ) / ( X1 - X0 ) );
const img = Buffer.alloc( W * H * 3 );
const mpp = ( X1 - X0 ) / W;
for ( let j = 0; j < H; j ++ ) for ( let i = 0; i < W; i ++ ) {

	const x = X0 + ( i + 0.5 ) * mpp, z = Z0 + ( j + 0.5 ) * mpp;
	const h = td.heightAt( x, z );
	let r, g, b;
	if ( h > 0 ) {

		const k = Math.min( 1, h / 120 );
		r = 70 + 120 * k; g = 120 + 60 * k; b = 60 + 80 * k;

	} else {

		const d = - h;
		const k = Math.min( 1, d / 40 );
		r = 150 * ( 1 - k ) + 10; g = 220 * ( 1 - k ) + 40; b = 230 * ( 1 - k * 0.6 ) + 25;
		// contours: 2, 4, 8, 15, 30 m
		for ( const c of [ 2, 4, 8, 15, 30 ] ) {

			const hn = - td.heightAt( x + mpp, z ), hs = - td.heightAt( x, z + mpp );
			if ( ( d - c ) * ( hn - c ) < 0 || ( d - c ) * ( hs - c ) < 0 ) { r = c < 4 ? 255 : 0; g = c < 4 ? 80 : c < 8 ? 255 : 0; b = c >= 15 ? 255 : 0; if ( c === 8 ) { r = 255; g = 255; b = 0; } }

		}

	}

	// grid every 100 m (thicker at 0 and every 500)
	const G = Number( process.env.GRID || 100 );
	const gx = Math.abs( ( ( x % G ) + G ) % G ), gz = Math.abs( ( ( z % G ) + G ) % G );
	if ( gx < mpp || gz < mpp ) { const major = Math.abs( x ) < mpp || Math.abs( z ) < mpp || Math.abs( x % 500 ) < mpp || Math.abs( z % 500 ) < mpp; r = major ? 255 : r * 0.6; g = major ? 255 : g * 0.6; b = major ? 255 : b * 0.6; }
	const o = ( j * W + i ) * 3;
	img[ o ] = r; img[ o + 1 ] = g; img[ o + 2 ] = b;

}

// PNG
const crcT = new Int32Array( 256 ).map( ( _, n ) => { let c = n; for ( let k = 0; k < 8; k ++ ) c = c & 1 ? 0xedb88320 ^ ( c >>> 1 ) : c >>> 1; return c; } );
const crc = ( buf ) => { let c = - 1; for ( const b of buf ) c = crcT[ ( c ^ b ) & 255 ] ^ ( c >>> 8 ); return ( c ^ - 1 ) >>> 0; };
const chunk = ( type, data ) => { const len = Buffer.alloc( 4 ); len.writeUInt32BE( data.length ); const td2 = Buffer.concat( [ Buffer.from( type ), data ] ); const c = Buffer.alloc( 4 ); c.writeUInt32BE( crc( td2 ) ); return Buffer.concat( [ len, td2, c ] ); };
const raw = Buffer.alloc( ( W * 3 + 1 ) * H );
for ( let j = 0; j < H; j ++ ) img.copy( raw, j * ( W * 3 + 1 ) + 1, j * W * 3, ( j + 1 ) * W * 3 );
const ihdr = Buffer.alloc( 13 ); ihdr.writeUInt32BE( W, 0 ); ihdr.writeUInt32BE( H, 4 ); ihdr[ 8 ] = 8; ihdr[ 9 ] = 2;
writeFileSync( out, Buffer.concat( [ Buffer.from( [ 137, 80, 78, 71, 13, 10, 26, 10 ] ), chunk( 'IHDR', ihdr ), chunk( 'IDAT', deflateSync( raw ) ), chunk( 'IEND', Buffer.alloc( 0 ) ) ] ) );
console.log( 'wrote', out, W, H, 'm/px', mpp );
