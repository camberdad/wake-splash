// node analyze.mjs work/<id>.f32 [win s] -> per window: t, loudness (dBFS), firing frequency (Hz, autocorrelation), brightness
import fs from 'node:fs';
const SR = 16000;
const buf = fs.readFileSync( process.argv[ 2 ] );
const x = new Float32Array( buf.buffer, buf.byteOffset, buf.length / 4 );
const W = Math.round( SR * Number( process.argv[ 3 ] || 0.5 ) );
const rows = [];
for ( let s = 0; s + W <= x.length; s += W ) {
	const w = x.subarray( s, s + W );
	let e = 0, zc = 0;
	for ( let i = 0; i < W; i ++ ) { e += w[ i ] * w[ i ]; if ( i && ( w[ i ] > 0 ) !== ( w[ i - 1 ] > 0 ) ) zc ++; }
	const rms = Math.sqrt( e / W );
	// autocorrelation pitch 35..400 Hz
	let best = 0, bl = 0;
	for ( let lag = Math.floor( SR / 400 ); lag <= Math.floor( SR / 35 ); lag ++ ) {
		let c = 0;
		for ( let i = 0; i + lag < W; i += 2 ) c += w[ i ] * w[ i + lag ];
		if ( c > best ) { best = c; bl = lag; }
	}
	const conf = best / ( e / 2 + 1e-9 );
	rows.push( { t: s / SR, db: 20 * Math.log10( rms + 1e-9 ), f0: bl ? SR / bl : 0, conf, zcr: zc / W * SR / 2 } );
}
for ( const r of rows ) console.log( `${ r.t.toFixed( 1 ).padStart( 5 ) }s ${ r.db.toFixed( 0 ).padStart( 4 ) } dB  f0 ${ r.f0.toFixed( 0 ).padStart( 4 ) } Hz (${ r.conf.toFixed( 2 ) })  bright ${ r.zcr.toFixed( 0 ).padStart( 5 ) }` );
