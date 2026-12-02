// node build-engine.mjs  -> ../../public/audio/pwc_idle.ogg, pwc_mid.ogg, pwc_high.ogg
//
// The jet skis' two-stroke engine, from a real recording (CC0): a Gilera Runner SP50 two-stroke scooter
// (lovretta, freesound 140384), idling and held at steady revs. Three seamless loops at three engine
// speeds; the game pitches each with the rpm and crossfades between them (src/race/RaceAudio.js).
//
// Needs node, ffmpeg (libopus) and raw/140384.ogg (node dl.mjs 140384:lovretta).
// Each loop: excerpt -> high-pass 35 Hz -> equal-power crossfade at the wrap -> RMS levelled to -20 dBFS
// -> Opus in Ogg, 64 kb/s.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const FF = process.env.FFMPEG || 'ffmpeg';
const SR = 48000;
fs.mkdirSync( 'work', { recursive: true } );
execFileSync( FF, [ '-v', 'error', '-y', '-i', 'raw/140384.ogg', '-ac', '1', '-ar', String( SR ), '-af', 'highpass=f=35', '-f', 'f32le', 'work/src.f32' ] );
const b = fs.readFileSync( 'work/src.f32' );
const x = new Float32Array( b.buffer, b.byteOffset, b.length / 4 );

// [ name, start s, loop length s, crossfade s ]
const LOOPS = [
	[ 'pwc_idle', 3.6, 3.0, 0.35 ],
	[ 'pwc_mid', 45.2, 6.0, 0.5 ],
	[ 'pwc_high', 27.0, 3.2, 0.4 ],
];

function wav( samples ) {

	const n = samples.length, buf = Buffer.alloc( 44 + n * 2 );
	buf.write( 'RIFF', 0 ); buf.writeUInt32LE( 36 + n * 2, 4 ); buf.write( 'WAVE', 8 ); buf.write( 'fmt ', 12 );
	buf.writeUInt32LE( 16, 16 ); buf.writeUInt16LE( 1, 20 ); buf.writeUInt16LE( 1, 22 ); buf.writeUInt32LE( SR, 24 );
	buf.writeUInt32LE( SR * 2, 28 ); buf.writeUInt16LE( 2, 32 ); buf.writeUInt16LE( 16, 34 ); buf.write( 'data', 36 ); buf.writeUInt32LE( n * 2, 40 );
	for ( let i = 0; i < n; i ++ ) buf.writeInt16LE( Math.max( - 32767, Math.min( 32767, Math.round( samples[ i ] * 32767 ) ) ), 44 + i * 2 );
	return buf;

}

for ( const [ name, t0, len, xf ] of LOOPS ) {

	const a = Math.round( t0 * SR ), L = Math.round( len * SR ), X = Math.round( xf * SR );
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
	fs.writeFileSync( `work/${ name }.wav`, wav( out ) );
	execFileSync( FF, [ '-v', 'error', '-y', '-i', `work/${ name }.wav`, '-c:a', 'libopus', '-b:a', '64k', `../../public/audio/${ name }.ogg` ] );
	console.log( `${ name }: ${ t0 }s +${ len }s, rms ${ ( 20 * Math.log10( rms ) ).toFixed( 1 ) } dBFS -> -20, peak ${ ( 20 * Math.log10( peak ) ).toFixed( 1 ) } dB, ${ fs.statSync( `../../public/audio/${ name }.ogg` ).size } bytes` );

}
