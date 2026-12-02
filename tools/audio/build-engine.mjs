// node build-engine.mjs [set ...]  -> ../../public/audio/eng_<set>_<n>.ogg
//
// The race craft's recorded engines: for each engine family, three excerpts at three engine speeds
// (idle, a held mid rev, high rev / under load), each a seamless loop. The game plays them as grains
// (short overlapping slices from random places, so no two seconds repeat) pitched by the rpm, and
// crossfades between the three, under its synthesised layers (src/race/EngineSound.js).
//
// All recordings are CC0 from freesound.org (see public/audio/CREDITS.md); fetch them with
//   node dl.mjs 140384:lovretta 675214:craigsmith 212441:wjauch 454201:kyles 454197:kyles 637744:kyles \
//     651534:overmedium 127980:Henaway 565598:C-V 451403:kyles 547050:szegvari 205581:qubodup
// Needs node and ffmpeg (libopus): FFMPEG=/path/to/ffmpeg node build-engine.mjs
// Each loop: excerpt -> high-pass -> equal-power crossfade at the wrap -> RMS levelled to -20 dBFS
// -> Opus in Ogg, 64 kb/s (mono).
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const FF = process.env.FFMPEG || 'ffmpeg';
const SR = 48000;

// set: [ [ source id, start s, loop length s, crossfade s ], x3 (idle, mid, high) ], plus a high-pass
const SETS = {
	// small two-stroke (the rec ski): a Gilera Runner SP50 scooter, idling and held at steady revs
	ski2s: { hp: 35, loops: [ [ '140384', 3.6, 3.0, 0.35 ], [ '140384', 45.2, 6.0, 0.5 ], [ '140384', 27.0, 3.2, 0.4 ] ] },
	// big-bore two-stroke (the stand-up): a two-stroke dirt bike, idle, a held mid rev, revving hard
	ski2b: { hp: 40, loops: [ [ '675214', 1.0, 2.4, 0.3 ], [ '675214', 19.3, 4.8, 0.4 ], [ '675214', 12.0, 3.6, 0.4 ] ] },
	// a real Sea-Doo on a lake: idle at the dock, cruising away, pulling away hard (the four-stroke skis,
	// under their own synthesised firing and the supercharger)
	ski4: { hp: 40, loops: [ [ '212441', 1.25, 2.7, 0.3 ], [ '212441', 9.0, 2.6, 0.3 ], [ '212441', 5.5, 2.2, 0.3 ] ] },
	// outboard: speed boat outboards bubbling in low gear, a medium throb, onboard at high speed
	outb: { hp: 30, loops: [ [ '454201', 30.0, 6.0, 0.5 ], [ '454197', 26.0, 12.0, 0.6 ], [ '637744', 20.0, 10.0, 0.6 ] ] },
	// V8: an idling V8, a big-block holding a rev, a V8 revving hard
	v8: { hp: 25, loops: [ [ '651534', 5.0, 2.6, 0.3 ], [ '127980', 1.5, 1.8, 0.25 ], [ '651534', 3.4, 1.0, 0.2 ] ] },
	// diesel: a diesel idling, a fishing boat's diesel pulling away, and revving
	diesel: { hp: 25, loops: [ [ '565598', 5.0, 6.0, 0.5 ], [ '451403', 69.5, 8.0, 0.6 ], [ '451403', 33.0, 4.0, 0.4 ] ] },
	// gas turbine: a turboprop's turbine, a jet engine test run
	turbine: { hp: 40, loops: [ [ '547050', 4.0, 10.0, 0.6 ], [ '205581', 26.0, 8.0, 0.6 ], [ '205581', 44.0, 8.0, 0.6 ] ] },
};

function wav( samples ) {

	const n = samples.length, buf = Buffer.alloc( 44 + n * 2 );
	buf.write( 'RIFF', 0 ); buf.writeUInt32LE( 36 + n * 2, 4 ); buf.write( 'WAVE', 8 ); buf.write( 'fmt ', 12 );
	buf.writeUInt32LE( 16, 16 ); buf.writeUInt16LE( 1, 20 ); buf.writeUInt16LE( 1, 22 ); buf.writeUInt32LE( SR, 24 );
	buf.writeUInt32LE( SR * 2, 28 ); buf.writeUInt16LE( 2, 32 ); buf.writeUInt16LE( 16, 34 ); buf.write( 'data', 36 ); buf.writeUInt32LE( n * 2, 40 );
	for ( let i = 0; i < n; i ++ ) buf.writeInt16LE( Math.max( - 32767, Math.min( 32767, Math.round( samples[ i ] * 32767 ) ) ), 44 + i * 2 );
	return buf;

}

fs.mkdirSync( 'work', { recursive: true } );
const decoded = new Map();
function source( id, hp ) {

	const key = id + ':' + hp;
	if ( ! decoded.has( key ) ) {

		execFileSync( FF, [ '-v', 'error', '-y', '-i', `raw/${ id }.ogg`, '-ac', '1', '-ar', String( SR ), '-af', `highpass=f=${ hp }`, '-f', 'f32le', `work/${ id }_${ hp }.f32` ] );
		const b = fs.readFileSync( `work/${ id }_${ hp }.f32` );
		decoded.set( key, new Float32Array( b.buffer, b.byteOffset, b.length / 4 ) );

	}

	return decoded.get( key );

}

const only = process.argv.slice( 2 );
let total = 0;
for ( const [ set, S ] of Object.entries( SETS ) ) {

	if ( only.length && ! only.includes( set ) ) continue;
	S.loops.forEach( ( [ id, t0, len, xf ], n ) => {

		const x = source( id, S.hp );
		const a = Math.round( t0 * SR ), L = Math.round( len * SR ), X = Math.round( xf * SR );
		if ( a + L + X > x.length ) throw new Error( `${ set } ${ n }: past the end of ${ id }` );
		const seg = x.subarray( a, a + L + X );
		const out = new Float32Array( L );
		for ( let i = 0; i < L; i ++ ) {

			if ( i < X ) {

				// the loop's start is the tail past the end, faded across into the head (equal power)
				const k = i / X;
				out[ i ] = seg[ i ] * Math.sin( k * Math.PI / 2 ) + seg[ L + i ] * Math.cos( k * Math.PI / 2 );

			} else out[ i ] = seg[ i ];

		}

		let e = 0;
		for ( const v of out ) e += v * v;
		const rms = Math.sqrt( e / L ), g = Math.pow( 10, - 20 / 20 ) / Math.max( rms, 1e-6 );
		let peak = 0;
		for ( let i = 0; i < L; i ++ ) peak = Math.max( peak, Math.abs( out[ i ] *= g ) );
		if ( peak > 0.98 ) for ( let i = 0; i < L; i ++ ) out[ i ] *= 0.98 / peak;
		const name = `eng_${ set }_${ n }`;
		fs.writeFileSync( `work/${ name }.wav`, wav( out ) );
		execFileSync( FF, [ '-v', 'error', '-y', '-i', `work/${ name }.wav`, '-c:a', 'libopus', '-b:a', '64k', `../../public/audio/${ name }.ogg` ] );
		const size = fs.statSync( `../../public/audio/${ name }.ogg` ).size;
		total += size;
		console.log( `${ name }: ${ id } ${ t0 }s +${ len }s, rms ${ ( 20 * Math.log10( rms ) ).toFixed( 1 ) } dBFS -> -20, peak ${ ( 20 * Math.log10( peak ) ).toFixed( 1 ) } dB, ${ size } bytes` );

	} );

}

console.log( `total ${ ( total / 1024 ).toFixed( 0 ) } KB` );
