import { Vector3, TorusGeometry } from '../../engine/index.js';
import { GeoKit, box, roundedBox, cylinder, sphere, mat4 } from '../../world/boat/GeoKit.js';
import { superLoft, tube, gridSurface, mirrorX, healCentreline, catmull } from './Loft.js';
import { hullRows, stripGeometry, transomCap, stations, planNormal } from './HullMesh.js';
import { PAT, TINT } from './CraftMaterial.js';

// Personal watercraft (jet skis), built procedurally on CraftLines.
//
//   sit-down (rec / performance / race): a deep-V hull with a one-piece deck: gunwales with a rubber
//     rub rail, non-skid footwells either side of a raised spine, the stitched seat on the spine, a
//     swim platform aft, the hood rising to the steering console with a display and mirrors, the
//     handlebars on their pivot; underneath the ride plate, intake grate and sponsons; the jet pump's
//     steering nozzle and reverse bucket at the transom
//   stand-up: a narrow hull with a long open tray you stand in, the hood forward and a hinged handle
//     pole reaching back to the bars
//
// Boat frame: +Z forward, +Y up, +X port, y = 0 the waterline at rest (CraftLines.solveFlotation).

const smooth = ( a, b, x ) => {

	const t = Math.max( 0, Math.min( 1, ( x - a ) / ( b - a ) ) );
	return t * t * ( 3 - 2 * t );

};
const mix = ( a, b, t ) => a + ( b - a ) * t;

const BLACK = 0x161718, CHARCOAL = 0x2a2c2f, GREY = 0x6b6f74, WHITE = 0xffffff;

// The deck of a sit-down ski at station t: points from the rub rail's inner top edge inboard to the
// centreline, split into strips: gunwale (rail top -> footwell wall), footwell (floor), spine (spine
// wall, shoulder and crown, which becomes the hood forward).
function sitDeck( lines, t, spec ) {

	const xs = lines.sheerX( t ), ys = lines.sheerY( t );
	const z = lines.zAt( t );
	const top = ys + spec.railUp;
	// footwell: open between fw0 and fw1 (stations), fading in / out
	const fw = smooth( spec.fw0, spec.fw0 + 0.07, t ) * ( 1 - smooth( spec.fw1 - 0.1, spec.fw1, t ) );
	// swim platform aft of the spine end: the deck stays low
	const plat = 1 - smooth( spec.spine0 - 0.03, spec.spine0 + 0.05, t );
	const gw = Math.max( 0.001, xs - mix( 0.02, spec.gunwaleW, Math.min( 1, xs / 0.3 ) ) );
	const floorY = mix( top, ys + spec.floorDrop, Math.max( fw, plat ) );
	// spine / hood half-width and height
	const hoodK = smooth( spec.hood0, spec.hood1, t );
	let spX = mix( spec.spineW, gw * 0.96, hoodK );
	spX = Math.min( spX, gw * 0.98 ) * ( 1 - plat );
	const bowDrop = smooth( spec.hoodPeak, 1.0, t );
	// (the hood rakes down to the bow: sleek, not bulbous)
	const hoodTop = mix( spec.consoleY, ys + 0.1, Math.pow( bowDrop, 0.75 ) );
	let spY = mix( spec.spineY, hoodTop - 0.08 * ( 1 - bowDrop ), hoodK );
	spY = mix( spY, floorY + 0.005, plat );
	const crownY = mix( spY + 0.02, hoodTop, hoodK );
	const fwInner = Math.min( gw - 0.02, spX + 0.03 * ( 1 - plat ) );
	const fwOuter = Math.max( fwInner, gw - 0.035 * fw );

	// the gunwale: flat on top, a rounded roundover into the footwell wall, a fillet onto the mat
	const r = Math.min( 0.028, Math.max( 0.002, ( top - floorY ) * 0.45 ), Math.max( 0.002, gw * 0.3 ) );
	// (the top rises a little inboard: a sculpted lip, not a flat shelf)
	const lip = 0.018 * Math.min( 1, xs / 0.3 );
	const gunwale = [ [ xs - 0.005, top ] ];
	for ( let i = 0; i <= 4; i ++ ) {

		const a = i / 4 * Math.PI / 2;
		gunwale.push( [ gw + r - r * Math.sin( a ), top + lip - r + r * Math.cos( a ) ] );

	}

	gunwale.push( [ gw - 0.006, mix( top - r, floorY, 0.6 ) ], [ fwOuter + 0.004 * fw, floorY + 0.006 * fw ], [ fwOuter, floorY ] );
	const floor = [
		[ fwOuter, floorY ],
		[ mix( fwOuter, fwInner, 0.5 ), floorY ],
		[ fwInner, floorY ],
	];
	const spine = [ [ fwInner, floorY ] ];
	// spine wall up to the shoulder, then a rounded crown to the centreline (superellipse quarter)
	const n = 16;
	for ( let i = 0; i <= n; i ++ ) {

		const th = i / n * Math.PI / 2;
		const c = Math.cos( th ), s = Math.sin( th );
		// a firm spine under the seat; the hood a smooth moulded dome with a raised ridge down its middle
		const e = 2 / mix( 3.0, 2.5, hoodK );
		const x = spX * Math.sign( c ) * Math.pow( Math.abs( c ), e );
		let y = floorY + ( crownY - floorY ) * Math.pow( Math.abs( s ), e );
		y += 0.022 * hoodK * ( 1 - 0.6 * bowDrop ) * Math.exp( - ( ( x / 0.07 ) ** 2 ) );
		spine.push( [ x, y ] );

	}

	spine[ spine.length - 1 ][ 0 ] = 0;
	const P = ( pts ) => pts.map( ( [ x, y ] ) => [ x, y, z ] );
	return { gunwale: P( gunwale ), floor: P( floor ), spine: P( spine ), hoodTop, crownY, floorY, spX };

}

// The deck of a stand-up: a tray between the gunwales aft, the hood forward
function standDeck( lines, t, spec ) {

	const xs = lines.sheerX( t ), ys = lines.sheerY( t ), z = lines.zAt( t );
	const top = ys + spec.railUp;
	const tray = 1 - smooth( spec.hood0 - 0.04, spec.hood0 + 0.04, t );
	const gw = Math.max( 0.001, xs - mix( 0.02, spec.gunwaleW, Math.min( 1, xs / 0.2 ) ) );
	const floorY = mix( top, ys + spec.floorDrop, tray );
	const hoodK = 1 - tray;
	const bowDrop = smooth( spec.hoodPeak, 1, t );
	const hoodTop = mix( spec.consoleY, ys + 0.08, Math.pow( bowDrop, 1.1 ) );
	const spX = Math.max( 0.001, gw * 0.97 * hoodK );
	const crownY = mix( floorY, hoodTop, hoodK );
	const gunwale = [ [ xs - 0.005, top ], [ gw, top ], [ gw - 0.005, mix( top, floorY, 0.5 ) ], [ gw - 0.012 * tray, floorY ] ];
	const floor = [ [ gw - 0.012 * tray, floorY ], [ ( gw - 0.012 * tray ) * 0.5, floorY ], [ 0.0001 + spX * 0.999, floorY ] ];
	const spine = [ [ 0.0001 + spX * 0.999, floorY ] ];
	const n = 9;
	for ( let i = 0; i <= n; i ++ ) {

		const th = i / n * Math.PI / 2;
		const c = Math.cos( th ), s = Math.sin( th );
		spine.push( [ spX * Math.pow( c, 2 / 2.6 ), floorY + ( crownY - floorY ) * Math.pow( s, 2 / 2.6 ) ] );

	}

	spine[ spine.length - 1 ][ 0 ] = 0;
	const P = ( pts ) => pts.map( ( [ x, y ] ) => [ x, y, z ] );
	return { gunwale: P( gunwale ), floor: P( floor ), spine: P( spine ), hoodTop, crownY, floorY, spX };

}

// ---------------------------------------------------------------- the ski

export function buildPWC( def, lines ) {

	const spec = {
		standUp: !! def.standUp,
		railUp: 0.04, gunwaleW: def.standUp ? 0.05 : 0.07, floorDrop: def.standUp ? - 0.02 : - 0.03,
		fw0: 0.1, fw1: 0.6, spine0: 0.08, spineW: 0.17, spineY: lines.sheerY( 0.35 ) + 0.2,
		hood0: def.standUp ? 0.6 : 0.5, hood1: def.standUp ? 0.72 : 0.66, hoodPeak: def.standUp ? 0.68 : 0.64,
		consoleY: lines.sheerY( 0.6 ) + ( def.standUp ? 0.22 : 0.44 ),
		...( def.deck || {} ),
	};
	const kit = new GeoKit();
	const add = ( bucket, geos, opts ) => {

		for ( const g of [].concat( geos ) ) if ( g ) kit.add( bucket, g, opts );

	};

	// ---- hull
	const N = 110;
	const { strips, T } = hullRows( lines, { n: N, nBottom: 14, nTop: 12, rail: { out: 0.022, up: spec.railUp } } );
	const HULL = { color: WHITE, rough: 0.3, pattern: PAT.hull };
	add( 'body', stripGeometry( strips.bottom ), { color: WHITE, rough: 0.35, pattern: PAT.bottom } );
	add( 'body', stripGeometry( strips.lip ), { color: WHITE, rough: 0.35, pattern: PAT.bottom } );
	add( 'body', stripGeometry( strips.topsides ), HULL );
	add( 'body', stripGeometry( strips.rail ), { color: BLACK, rough: 0.7, pattern: PAT.rubber } );

	// ---- deck
	const deckFn = spec.standUp ? standDeck : sitDeck;
	const D = { gunwale: [], floor: [], spine: [] };
	const info = [];
	for ( const t of T ) {

		const d = deckFn( lines, t, spec );
		D.gunwale.push( d.gunwale );
		D.floor.push( d.floor );
		D.spine.push( d.spine );
		info.push( { t, ...d } );

	}

	add( 'body', stripGeometry( D.gunwale ), { color: WHITE, rough: 0.3, pattern: PAT.deck } );
	add( 'body', stripGeometry( D.floor ), { color: 0x202224, rough: 0.85, pattern: PAT.nonskid } );
	add( 'body', stripGeometry( D.spine, { heal: true } ), { color: WHITE, rough: 0.3, pattern: PAT.deck } );

	// transom: the aft section closed (hull + rail + deck), and the spine's aft end
	const t0 = 0;
	const ring = [ ...strips.bottom[ 0 ], ...strips.lip[ 0 ].slice( 1 ), ...strips.topsides[ 0 ].slice( 1 ), ...strips.rail[ 0 ].slice( 1 ), ...D.gunwale[ 0 ].slice( 1 ), ...D.floor[ 0 ].slice( 1 ), ...D.spine[ 0 ].slice( 1 ) ];
	add( 'body', transomCap( ring ), { color: 0x1a1b1d, rough: 0.5 } );
	void t0;

	// ---- underneath: ride plate, intake grate, sponsons, keel guard
	const kz = ( t ) => lines.zAt( t );
	const keelAft = lines.keelY( 0.05 );
	// the ride plate: brushed aluminium, rounded corners, a row of countersunk bolts each side
	add( 'body', roundedBox( 0.32, 0.012, 0.42, 0.005, 1 ).applyMatrix4( mat4( 0, keelAft - 0.012, lines.zAft + 0.2 ) ), { color: 0xb8bcc0, rough: 0.3, metal: 1, pattern: PAT.alu } );
	for ( const s of [ 1, - 1 ] ) for ( let i = 0; i < 4; i ++ ) add( 'body', cylinder( 0.009, 0.009, 0.004, 8 ).applyMatrix4( mat4( s * 0.13, keelAft - 0.019, lines.zAft + 0.04 + i * 0.11 ) ), { color: 0x5a5e62, rough: 0.25, metal: 1, pattern: PAT.chrome } );
	// the intake: a dark recess under the hull with a grate of stainless bars across it
	const iy = lines.keelY( 0.25 ), iz = kz( 0.25 );
	add( 'body', roundedBox( 0.22, 0.012, 0.56, 0.006, 1 ).applyMatrix4( mat4( 0, iy - 0.002, iz ) ), { color: 0x050506, rough: 0.8 } );
	for ( let i = 0; i < 7; i ++ ) add( 'body', box( 0.012, 0.014, 0.5 ).applyMatrix4( mat4( - 0.084 + i * 0.028, iy - 0.009, iz ) ), { color: 0x8f9499, rough: 0.25, metal: 1, pattern: PAT.chrome } );
	for ( const s of [ 1, - 1 ] ) {

		const t = 0.09;
		const x = lines.chineX( t ) + 0.03, y = lines.chineY( t ) + 0.02;
		const fin = sponson( 0.34, 0.07, 0.012 );
		fin.applyMatrix4( mat4( s * x, y, kz( t ), 0, 0, s * - 0.25 ) );
		add( 'body', fin, { color: BLACK, rough: 0.5, pattern: PAT.rubber } );

	}

	// ---- jet pump: venturi, steering nozzle, reverse bucket (the nozzle is a part: it steers)
	const pumpY = keelAft + 0.13;
	add( 'body', cylinder( 0.085, 0.1, 0.18, 18 ).applyMatrix4( mat4( 0, pumpY, lines.zAft - 0.05, Math.PI / 2 ) ), { color: 0x3a3d40, rough: 0.35, metal: 1, pattern: PAT.alu } );
	const nozzle = new GeoKit();
	// the steering nozzle: a tapered stainless cone with machined rings, its pivot ears and the steering arm
	nozzle.add( 'p', cylinder( 0.072, 0.058, 0.17, 24, 1, true ).applyMatrix4( mat4( 0, 0, - 0.085, Math.PI / 2 ) ), { color: 0xa9aeb3, rough: 0.15, metal: 1, pattern: PAT.chrome } );
	for ( const zr of [ - 0.03, - 0.16 ] ) nozzle.add( 'p', new TorusGeometry( zr < - 0.1 ? 0.06 : 0.072, 0.006, 6, 24 ).applyMatrix4( mat4( 0, 0, zr ) ), { color: 0x6d7276, rough: 0.2, metal: 1, pattern: PAT.chrome } );
	for ( const s of [ 1, - 1 ] ) nozzle.add( 'p', roundedBox( 0.03, 0.04, 0.05, 0.01, 1 ).applyMatrix4( mat4( s * 0.075, 0, - 0.04 ) ), { color: 0x2b2d30, rough: 0.3, metal: 1, pattern: PAT.alu } );
	nozzle.add( 'p', box( 0.015, 0.015, 0.1 ).applyMatrix4( mat4( 0.06, 0.06, - 0.02, 0.6 ) ), { color: 0x2b2d30, rough: 0.3, metal: 1, pattern: PAT.alu } );
	// the reverse bucket: a curved scoop hung over the nozzle on two arms
	const [ scoop ] = superLoft( ( u ) => ( { z: - 0.17 - u * 0.09, cx: 0, cy: 0.02 - u * 0.03, a: 0.11, b: 0.085, n: 2.2 } ), { rows: 6, cols: 14, half: true, th0: 0, th1: Math.PI / 2 } );
	nozzle.add( 'p', scoop, { color: BLACK, rough: 0.45 } );
	nozzle.add( 'p', mirrorX( scoop ), { color: BLACK, rough: 0.45 } );
	for ( const s of [ 1, - 1 ] ) nozzle.add( 'p', box( 0.01, 0.035, 0.2 ).applyMatrix4( mat4( s * 0.1, 0.035, - 0.1, 0.12 ) ), { color: BLACK, rough: 0.5 } );

	// re-boarding step and stern eyes
	add( 'body', box( 0.24, 0.02, 0.1 ).applyMatrix4( mat4( 0, lines.sheerY( 0 ) - 0.12, lines.zAft - 0.07 ) ), { color: BLACK, rough: 0.6, pattern: PAT.rubber } );
	add( 'body', box( 0.08, 0.04, 0.03 ).applyMatrix4( mat4( 0, lines.sheerY( 1 ) + 0.02, lines.zBow - 0.02 ) ), { color: 0xc0c4c8, rough: 0.2, metal: 1, pattern: PAT.chrome } );

	// ---- console: where the hood peaks. Handlebar pivot, display, mirrors
	const helmT = spec.hoodPeak - 0.04;
	const hInfo = info.reduce( ( a, b ) => Math.abs( b.t - helmT ) < Math.abs( a.t - helmT ) ? b : a );
	const zHelm = lines.zAt( helmT );
	const yHelm = hInfo.crownY;
	const parts = {};
	const anchors = {};

	if ( ! spec.standUp ) {

		// the seat on the spine: a stitched vinyl cushion, two-tone with a coloured welt
		const s0 = spec.spine0 + 0.03, s1 = spec.hood0 + 0.04;
		const seatZ0 = lines.zAt( s0 ), seatZ1 = lines.zAt( s1 );
		const crownAt = ( z ) => {

			const t = lines.tAtSheerZ( z );
			const i = info.reduce( ( a, b ) => Math.abs( b.t - t ) < Math.abs( a.t - t ) ? b : a );
			return i;

		};

		const seatH = 0.13;
		const seatFn = ( u ) => {

			const z = mix( seatZ0, seatZ1, u );
			const ci = crownAt( z );
			const w = 0.19 * ( 0.9 + 0.1 * Math.sin( u * Math.PI ) ) * ( 1 - 0.25 * smooth( 0.75, 1, u ) );
			// the seat steps up a little for the passenger (aft), rounded ends
			const end = Math.sin( Math.min( 1, Math.min( u, 1 - u ) / 0.07 ) * Math.PI / 2 );
			const h = seatH * ( 0.35 + 0.65 * end ) + 0.025 * smooth( 0.0, 0.35, 1 - u );
			return { z, cx: 0, cy: ci.crownY + h * 0.5 - 0.01, a: Math.max( 0.01, w * ( 0.6 + 0.4 * end ) ), b: h * 0.55 + 0.01, n: 3.2 };

		};

		const [ seat, seatCapA, seatCapB ] = superLoft( seatFn, { rows: 36, cols: 18, capStart: true, capEnd: true } );
		healCentreline( seat );
		const seatParts = [ seat, mirrorX( seat ) ];
		for ( const c of [ seatCapA, seatCapB ] ) if ( c ) seatParts.push( c, mirrorX( c ) );
		add( 'body', seatParts, { color: 0x1d1f22, rough: 0.45, pattern: PAT.vinyl } );
		// coloured welt along the seat's lower edge
		const welt = [];
		for ( let i = 0; i <= 24; i ++ ) {

			const s = seatFn( 0.04 + 0.92 * i / 24 );
			welt.push( [ s.a * 0.98, s.cy - s.b * 0.55, s.z ] );

		}

		for ( const sgn of [ 1, - 1 ] ) add( 'body', tube( welt.map( ( [ x, y, z ] ) => [ sgn * x, y, z ] ), 0.012, 6 ), { color: WHITE, rough: 0.4, pattern: PAT.vinyl, anim: TINT.accent } );
		// grab handle behind the seat (a loop strap / moulded bar)
		const gz = seatZ0 - 0.02, gy = seatFn( 0.02 ).cy;
		add( 'body', tube( catmull( [ [ - 0.14, gy - 0.04, gz + 0.05 ], [ - 0.12, gy + 0.05, gz - 0.06 ], [ 0.12, gy + 0.05, gz - 0.06 ], [ 0.14, gy - 0.04, gz + 0.05 ] ], 14 ), 0.016, 8 ), { color: BLACK, rough: 0.5, pattern: PAT.rubber } );
		anchors.seat = new Vector3( 0, seatFn( 0.42 ).cy + seatFn( 0.42 ).b * 0.8, mix( seatZ0, seatZ1, 0.42 ) );
		anchors.footY = info[ Math.round( info.length * 0.35 ) ].floorY;

		// display binnacle on the console, angled toward the rider
		const binn = roundedBox( 0.26, 0.07, 0.14, 0.02, 2 ).applyMatrix4( mat4( 0, yHelm + 0.05, zHelm + 0.06, - 0.5 ) );
		add( 'body', binn, { color: BLACK, rough: 0.4 } );
		add( 'body', box( 0.2, 0.004, 0.09 ).applyMatrix4( mat4( 0, yHelm + 0.088, zHelm + 0.045, - 0.5 ) ), { color: 0x050505, rough: 0.1, pattern: PAT.lcd } );
		// windscreen visor over the display
		add( 'body', roundedBox( 0.36, 0.012, 0.16, 0.005, 1 ).applyMatrix4( mat4( 0, yHelm + 0.12, zHelm + 0.14, - 0.9 ) ), { color: 0x0e1012, rough: 0.15, pattern: PAT.carbon } );

	} else {

		anchors.footY = info[ Math.round( info.length * 0.3 ) ].floorY;
		anchors.seat = new Vector3( 0, anchors.footY + 0.02, lines.zAt( 0.28 ) );

	}

	// mirrors on the hood shoulders
	if ( ! spec.standUp ) for ( const s of [ 1, - 1 ] ) {

		const mt = spec.hoodPeak + 0.06;
		const mi = info.reduce( ( a, b ) => Math.abs( b.t - mt ) < Math.abs( a.t - mt ) ? b : a );
		const mx = mi.spX * 0.95, my = mi.crownY - 0.03, mz = lines.zAt( mt );
		add( 'body', tube( [ [ s * mx * 0.8, my - 0.02, mz ], [ s * ( mx + 0.06 ), my + 0.06, mz - 0.03 ] ], 0.012, 6 ), { color: BLACK, rough: 0.5 } );
		const head = sphere( 0.06, 14, 10 ).applyMatrix4( mat4( s * ( mx + 0.1 ), my + 0.08, mz - 0.04, 0, s * 0.25, 0, 1, 0.55, 0.35 ) );
		add( 'body', head, { color: WHITE, rough: 0.3, pattern: PAT.cowl, anim: TINT.primary } );
		add( 'body', box( 0.095, 0.05, 0.005 ).applyMatrix4( mat4( s * ( mx + 0.1 ), my + 0.08, mz - 0.062, 0, s * 0.25, 0 ) ), { color: 0xd0d8e0, rough: 0.02, metal: 1, pattern: PAT.chrome } );

	}

	// hood detail: a carbon intake vent and the front storage lid seam (a raised panel)
	{

		const vt = Math.min( 0.92, spec.hoodPeak + 0.13 );
		const vi = info.reduce( ( a, b ) => Math.abs( b.t - vt ) < Math.abs( a.t - vt ) ? b : a );
		const slope = Math.atan2( ( lines.sheerY( 1 ) + 0.1 ) - vi.crownY, lines.zBow - lines.zAt( vt ) );
		add( 'body', roundedBox( vi.spX * 0.9, 0.012, 0.16, 0.006, 1 ).applyMatrix4( mat4( 0, vi.crownY + 0.003, lines.zAt( vt ), - slope ) ), { color: 0x101112, rough: 0.3, pattern: PAT.carbon } );

	}

	// ---- handlebars (a part: it turns with the steering)
	const bars = new GeoKit();
	if ( ! spec.standUp ) {

		const w = def.barW || 0.78;
		const barY = 0.14, barZ = - 0.06;
		const bar = catmull( [ [ - w / 2, barY + 0.03, barZ - 0.04 ], [ - w * 0.3, barY, barZ ], [ 0, barY - 0.01, barZ + 0.01 ], [ w * 0.3, barY, barZ ], [ w / 2, barY + 0.03, barZ - 0.04 ] ], 20 );
		for ( const g of tube( bar, 0.0145, 12 ) ) bars.add( 'p', g, { color: 0x2b2d30, rough: 0.25, metal: 1, pattern: PAT.alu } );
		// the steering post and its shroud, the riser clamp, the bar pad
		bars.add( 'p', cylinder( 0.028, 0.042, 0.14, 16 ).applyMatrix4( mat4( 0, 0.06, - 0.02 ) ), { color: BLACK, rough: 0.45 } );
		bars.add( 'p', roundedBox( 0.09, 0.04, 0.05, 0.012, 2 ).applyMatrix4( mat4( 0, barY - 0.012, barZ ) ), { color: 0x2b2d30, rough: 0.3, metal: 1, pattern: PAT.alu } );
		bars.add( 'p', roundedBox( 0.2, 0.045, 0.06, 0.02, 3 ).applyMatrix4( mat4( 0, barY + 0.022, barZ + 0.012 ) ), { color: WHITE, rough: 0.4, pattern: PAT.vinyl, anim: TINT.accent } );
		for ( const s of [ 1, - 1 ] ) {

			const gx = s * ( w / 2 - 0.075 );
			// a ribbed rubber grip with a flanged inner end and a bar-end weight
			for ( let i = 0; i < 6; i ++ ) bars.add( 'p', cylinder( 0.0225, 0.0225, 0.019, 14 ).applyMatrix4( mat4( gx - s * 0.05 + s * i * 0.02, barY + 0.022, barZ - 0.022, 0, 0, Math.PI / 2 ) ), { color: 0x1a1b1d, rough: 0.85, pattern: PAT.rubber } );
			bars.add( 'p', cylinder( 0.03, 0.03, 0.008, 14 ).applyMatrix4( mat4( gx - s * 0.066, barY + 0.022, barZ - 0.022, 0, 0, Math.PI / 2 ) ), { color: 0x1a1b1d, rough: 0.7, pattern: PAT.rubber } );
			bars.add( 'p', cylinder( 0.018, 0.02, 0.025, 12 ).applyMatrix4( mat4( gx + s * 0.075, barY + 0.025, barZ - 0.028, 0, 0, Math.PI / 2 ) ), { color: 0xb0b4b8, rough: 0.15, metal: 1, pattern: PAT.chrome } );
			// switch pod; the throttle trigger (right) and brake lever (left) under the grip
			bars.add( 'p', roundedBox( 0.045, 0.035, 0.04, 0.01, 2 ).applyMatrix4( mat4( gx - s * 0.085, barY + 0.03, barZ - 0.01 ) ), { color: 0x141516, rough: 0.5 } );
			bars.add( 'p', roundedBox( 0.07, 0.014, 0.016, 0.006, 1 ).applyMatrix4( mat4( gx, barY + 0.008, barZ + 0.018, 0.35 ) ), { color: 0x2b2d30, rough: 0.3, metal: 1, pattern: PAT.alu } );

		}

		parts.bars = { kit: bars, pivot: new Vector3( 0, yHelm + 0.06, zHelm ), maxTurn: 0.35 };
		anchors.grips = [ new Vector3( w / 2 - 0.08, yHelm + 0.06 + barY + 0.022, zHelm + barZ - 0.022 ), new Vector3( - ( w / 2 - 0.08 ), yHelm + 0.06 + barY + 0.022, zHelm + barZ - 0.022 ) ];

	} else {

		// stand-up: a handle pole hinged at the bow, raised, the bars at its end
		const hingeZ = lines.zAt( 0.86 ), hingeY = info.reduce( ( a, b ) => Math.abs( b.t - 0.86 ) < Math.abs( a.t - 0.86 ) ? b : a ).crownY + 0.02;
		const poleLen = 0.95;
		const ang = 0.62; // raised: the pole leans back toward the rider
		const end = [ 0, hingeY + Math.sin( ang ) * poleLen, hingeZ - Math.cos( ang ) * poleLen ];
		add( 'body', roundedBox( 0.16, 0.1, 0.12, 0.02, 2 ).applyMatrix4( mat4( 0, hingeY, hingeZ ) ), { color: BLACK, rough: 0.5 } );
		const pole = new GeoKit();
		const L = poleLen;
		pole.add( 'p', roundedBox( 0.14, 0.09, L, 0.03, 2 ).applyMatrix4( mat4( 0, 0, - L / 2 ) ), { color: WHITE, rough: 0.3, pattern: PAT.cowl, anim: TINT.primary } );
		const w = 0.68;
		const bar = catmull( [ [ - w / 2, 0.06, - L - 0.02 ], [ - w * 0.25, 0.03, - L ], [ w * 0.25, 0.03, - L ], [ w / 2, 0.06, - L - 0.02 ] ], 16 );
		for ( const g of tube( bar, 0.014, 8 ) ) pole.add( 'p', g, { color: 0x2b2d30, rough: 0.3, metal: 1, pattern: PAT.alu } );
		for ( const s of [ 1, - 1 ] ) pole.add( 'p', cylinder( 0.022, 0.022, 0.13, 12 ).applyMatrix4( mat4( s * ( w / 2 - 0.07 ), 0.058, - L - 0.018, 0, 0, Math.PI / 2 ) ), { color: BLACK, rough: 0.8, pattern: PAT.rubber } );
		// the pole is a part: it pivots at the hinge (pitched up by `ang`) and the bars turn with it
		parts.bars = { kit: pole, pivot: new Vector3( 0, hingeY, hingeZ ), pitch: ang, maxTurn: 0.3, yawFirst: true };
		anchors.grips = [ new Vector3( w / 2 - 0.07, end[ 1 ] + 0.05, end[ 2 ] ), new Vector3( - ( w / 2 - 0.07 ), end[ 1 ] + 0.05, end[ 2 ] ) ];

	}

	// ---- anchors (boat frame)
	anchors.nozzle = new Vector3( 0, pumpY, lines.zAft - 0.04 );
	anchors.rooster = new Vector3( 0, pumpY + 0.05, lines.zAft - 0.25 );
	anchors.helmEye = new Vector3( 0, ( anchors.seat ? anchors.seat.y : yHelm ) + ( spec.standUp ? 1.55 : 0.85 ), ( anchors.seat ? anchors.seat.z : zHelm ) + ( spec.standUp ? 0.2 : 0.12 ) );
	anchors.bowSpray = [];
	for ( const t of [ 0.55, 0.68, 0.8 ] ) {

		const z = lines.zAt( t );
		for ( const s of [ 1, - 1 ] ) anchors.bowSpray.push( new Vector3( s * ( lines.halfBeamAt( z ) + 0.02 ), 0.04, z ) );

	}

	parts.nozzle = { kit: nozzle, pivot: new Vector3( 0, pumpY, lines.zAft - 0.04 ), maxTurn: 0.4 };

	const body = kit.merged( 'body' );
	return {
		body, parts, anchors,
		hull: hullOnly( strips ),
		livery: {
			length: lines.length,
			chineY: lines.chineY( 0.5 ),
			sheerY: lines.sheerY( 0.5 ) + spec.railUp * 0.2,
			numH: def.standUp ? 0.16 : 0.2,
			numZ: lines.zAt( 0.8 ),
			numY: ( lines.chineY( 0.8 ) + lines.sheerY( 0.8 ) ) / 2 + 0.03,
		},
		rider: def.standUp ? 'stand' : 'sit',
	};

}

// a flat sponson fin: a thin triangle-ish plate, its long edge on the hull
function sponson( len, w, th ) {

	const g = box( th, w, len );
	const p = g.attributes.position.array;
	for ( let i = 0; i < p.length; i += 3 ) {

		// taper toward the front (z +)
		const k = ( p[ i + 2 ] / len + 0.5 );
		p[ i + 1 ] *= 1 - 0.8 * k;
		p[ i ] += w * 0.5;

	}

	g.computeVertexNormals();
	return g;

}

// the hull below the sheer only (for the water mask: no sea drawn inside the hull)
function hullOnly( strips ) {

	const kit = new GeoKit();
	for ( const k of [ 'bottom', 'lip', 'topsides' ] ) for ( const g of stripGeometry( strips[ k ] ) ) kit.add( 'h', g, {} );
	return kit.merged( 'h' );

}

export { stations, planNormal, gridSurface };
