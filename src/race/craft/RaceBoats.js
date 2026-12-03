import { Vector3, TorusGeometry } from '../../engine/index.js';
import { GeoKit, box, roundedBox, cylinder, sphere, mat4 } from '../../world/boat/GeoKit.js';
import { superLoft, tube, gridSurface, mirrorX, healCentreline, catmull, capPolygon, extrudeProfile } from './Loft.js';
import { hullRows, stripGeometry, transomCap, stations } from './HullMesh.js';
import { CraftLines } from './CraftLines.js';
import { PAT, TINT } from './CraftMaterial.js';
import { navLights } from './Fittings.js';

// Race boats, built procedurally on CraftLines (see PWC.js for the skis):
//   bass      a metal-flake bass boat: pad V hull, carpeted casting decks, twin consoles with wrap-around
//             screens, bucket seats, a 250 hp outboard on a jack plate, a stowed trolling motor
//   offshore  a long stepped deep-V: foredeck, a padded cockpit with standing bolsters for two, a raked
//             wrap-around screen, the engine hatch with NACA scoops, twin sterndrives
//   cat       an offshore catamaran: two sponsons and the tunnel between, a fighter canopy, twin
//             surface drives with rudders, a carbon wing on twin fins
//   hydro     an unlimited hydroplane: forward sponsons on a pickle-fork wing, the slim afterplane, the
//             driver's capsule, the turbine cowl and intake, the tail fin and wing, the surface prop

const smooth = ( a, b, x ) => {

	const t = Math.max( 0, Math.min( 1, ( x - a ) / ( b - a ) ) );
	return t * t * ( 3 - 2 * t );

};
const mix = ( a, b, t ) => a + ( b - a ) * t;

const BLACK = 0x141517, CHARCOAL = 0x2a2c2f, WHITE = 0xffffff, CARPET = 0x3a3d42;

function newKit() {

	const kit = new GeoKit();
	const add = ( bucket, geos, opts ) => {

		for ( const g of [].concat( geos ) ) if ( g ) kit.add( bucket, g, opts );

	};
	return { kit, add };

}

// a deck from the rub rail inboard: profileFn( t ) -> { strips: { name: [ [ x, y ], ... ] } } (same
// point counts at every station). Returns rows per strip name.
function deckRows( lines, T, profileFn ) {

	const out = {};
	for ( const t of T ) {

		const z = lines.zAt( t );
		const s = profileFn( t );
		for ( const k in s ) ( out[ k ] || ( out[ k ] = [] ) ).push( s[ k ].map( ( [ x, y ] ) => [ x, y, z ] ) );

	}

	return out;

}

// a crowned / recessed deck profile: from the rail's inner top edge to the centreline
function deckProfile( xs, top, gw, floorY, k, crown, nIn = 12 ) {

	// flat on top, a rounded roundover into the cockpit side, a fillet onto the sole
	const r = Math.min( 0.04, Math.max( 0.002, Math.abs( top - floorY ) * 0.4 ), Math.max( 0.002, gw * 0.2 ) );
	const gunwale = [ [ xs - 0.005, top ] ];
	for ( let i = 0; i <= 4; i ++ ) {

		const a = i / 4 * Math.PI / 2;
		gunwale.push( [ gw + r - r * Math.sin( a ), top - r + r * Math.cos( a ) ] );

	}

	gunwale.push( [ gw - 0.008, mix( top - r, floorY, 0.55 ) ], [ gw - 0.016 * k, floorY ] );
	const inner = [ [ gw - 0.016 * k, floorY ] ];
	for ( let i = 1; i <= nIn; i ++ ) {

		const u = i / nIn;
		const x = ( gw - 0.016 * k ) * ( 1 - u );
		inner.push( [ x, floorY + crown * ( 1 - ( 1 - u ) * ( 1 - u ) ) ] );

	}

	inner[ inner.length - 1 ][ 0 ] = 0;
	return { gunwale, inner };

}

// a steering wheel (torus rim + spokes), facing -z (toward the driver), centre at the origin
function steeringWheel( r = 0.17 ) {

	const parts = [];
	const rim = new TorusGeometry( r, 0.016, 8, 28 );
	parts.push( rim );
	for ( let i = 0; i < 3; i ++ ) {

		const a = Math.PI / 2 + i * Math.PI * 2 / 3;
		parts.push( ...tube( [ [ 0, 0, 0 ], [ Math.cos( a ) * r, Math.sin( a ) * r, 0 ] ], 0.01, 6 ) );

	}

	parts.push( cylinder( 0.035, 0.035, 0.05, 12 ).applyMatrix4( mat4( 0, 0, 0.02, Math.PI / 2 ) ) );
	return parts;

}

// a curved windscreen: an arc of panel across the boat at z0, from x -w..w, height h, raked back by rake
function windscreen( w, h, z0, y0, rake, wrap = 0.25, cols = 24 ) {

	const rows = [];
	for ( let i = 0; i <= 3; i ++ ) {

		const v = i / 3;
		const row = [];
		for ( let j = 0; j <= cols; j ++ ) {

			const u = j / cols * 2 - 1;
			const x = u * w;
			// wraps back at the sides
			const zb = z0 - wrap * u * u;
			row.push( [ x * ( 1 - v * 0.06 ), y0 + v * h, zb - v * h * Math.tan( rake ) ] );

		}

		rows.push( row );

	}

	return gridSurface( rows, { flip: false } );

}

// a padded seat: cushion + back, at (x, y floor, z), facing +z
function bucketSeat( add, x, y, z, { w = 0.5, h = 0.42, back = 0.62, tint = TINT.trim } = {} ) {

	add( 'body', roundedBox( w, 0.14, 0.48, 0.05, 3 ).applyMatrix4( mat4( x, y + h, z ) ), { color: WHITE, rough: 0.45, pattern: PAT.vinyl, anim: tint } );
	add( 'body', roundedBox( w, back, 0.13, 0.05, 3 ).applyMatrix4( mat4( x, y + h + back / 2, z - 0.24, - 0.22 ) ), { color: WHITE, rough: 0.45, pattern: PAT.vinyl, anim: tint } );
	add( 'body', roundedBox( w * 0.85, 0.04, 0.05, 0.015, 2 ).applyMatrix4( mat4( x, y + h + back * 0.72, z - 0.31, - 0.22 ) ), { color: WHITE, rough: 0.4, pattern: PAT.vinyl, anim: TINT.accent } );
	add( 'body', cylinder( 0.06, 0.08, h - 0.05, 12 ).applyMatrix4( mat4( x, y + ( h - 0.05 ) / 2, z ) ), { color: 0xb0b4b8, rough: 0.25, metal: 1, pattern: PAT.chrome } );

}

// a standing bolster (offshore racing): a tall padded lean seat with side wings
function bolster( add, x, y, z ) {

	add( 'body', roundedBox( 0.5, 0.18, 0.4, 0.06, 3 ).applyMatrix4( mat4( x, y + 0.68, z ) ), { color: WHITE, rough: 0.45, pattern: PAT.vinyl, anim: TINT.trim } );
	add( 'body', roundedBox( 0.52, 0.55, 0.14, 0.06, 3 ).applyMatrix4( mat4( x, y + 0.98, z - 0.24, - 0.12 ) ), { color: WHITE, rough: 0.45, pattern: PAT.vinyl, anim: TINT.trim } );
	for ( const s of [ 1, - 1 ] ) add( 'body', roundedBox( 0.08, 0.4, 0.36, 0.035, 2 ).applyMatrix4( mat4( x + s * 0.27, y + 0.95, z - 0.08 ) ), { color: WHITE, rough: 0.45, pattern: PAT.vinyl, anim: TINT.accent } );
	add( 'body', box( 0.3, 0.6, 0.3 ).applyMatrix4( mat4( x, y + 0.3, z - 0.05 ) ), { color: BLACK, rough: 0.6 } );

}

// a three-blade propeller around the z axis (radius r), at the origin, blades raked aft
function propeller( r = 0.17, blades = 3, { hubR = 0.04, len = 0.12, cleaver = false } = {} ) {

	const parts = [ cylinder( hubR * 0.8, hubR, len, 14 ).applyMatrix4( mat4( 0, 0, 0, Math.PI / 2 ) ) ];
	parts.push( sphere( hubR * 0.8, 12, 8 ).applyMatrix4( mat4( 0, 0, - len / 2, 0, 0, 0, 1, 1, 0.9 ) ) );
	for ( let i = 0; i < blades; i ++ ) {

		const a = i / blades * Math.PI * 2;
		// a blade: a thin twisted plate from the hub out
		const rows = [];
		for ( let k = 0; k <= 6; k ++ ) {

			const rr = hubR + ( r - hubR ) * k / 6;
			const chord = ( cleaver ? 0.09 : 0.11 ) * Math.sin( Math.PI * ( 0.15 + 0.75 * k / 6 ) ) + 0.02;
			const twist = 0.9 - 0.4 * k / 6;
			const row = [];
			for ( let j = 0; j <= 4; j ++ ) {

				const c = ( j / 4 - 0.5 ) * chord;
				const th = a + c / rr * Math.cos( twist );
				row.push( [ Math.cos( th ) * rr, Math.sin( th ) * rr, - c * Math.sin( twist ) - k / 6 * 0.025 ] );

			}

			rows.push( row );

		}

		parts.push( gridSurface( rows ) );

	}

	return parts;

}

// an outboard motor (pivot at the steering axis on the transom): cowl, midsection, leg, plate, torpedo,
// skeg; the prop is its own part (it spins). Returns { kit, prop: { geo, pos } }
function outboard( height = 0.95, legDrop = 0.75, { cowlTint = TINT.none, cowlColor = 0x0e0f11 } = {} ) {

	const { kit, add } = newKit();
	const top = height;
	// cowling: a rounded hood, longer than it is wide
	const [ cowl, ca, cb ] = superLoft( ( u ) => {

		const z = mix( - 0.62, 0.08, u );
		const k = Math.sin( Math.min( 1, Math.min( u, 1 - u ) / 0.25 ) * Math.PI / 2 );
		return { z, cx: 0, cy: top - 0.28, a: 0.2 + 0.06 * k, b: 0.12 + 0.2 * k, n: 2.8 };

	}, { rows: 20, cols: 16, capStart: true, capEnd: true } );
	healCentreline( cowl );
	const cowlParts = [ cowl, mirrorX( cowl ) ];
	for ( const c of [ ca, cb ] ) if ( c ) cowlParts.push( c, mirrorX( c ) );
	add( 'p', cowlParts, { color: cowlColor, rough: 0.2, pattern: PAT.cowl, anim: cowlTint } );
	// a coloured band round the cowl's waist
	add( 'p', roundedBox( 0.53, 0.05, 0.72, 0.02, 2 ).applyMatrix4( mat4( 0, top - 0.42, - 0.27 ) ), { color: WHITE, rough: 0.3, pattern: PAT.cowl, anim: TINT.accent } );
	// lower cowl / midsection and the swivel bracket
	add( 'p', roundedBox( 0.36, 0.3, 0.46, 0.06, 2 ).applyMatrix4( mat4( 0, top - 0.6, - 0.22 ) ), { color: 0x101112, rough: 0.35 } );
	add( 'p', roundedBox( 0.22, 0.4, 0.16, 0.03, 2 ).applyMatrix4( mat4( 0, top - 0.75, 0.02 ) ), { color: 0x2a2c2e, rough: 0.35, metal: 0.8, pattern: PAT.alu } );
	// the leg (driveshaft housing): a streamlined strut
	const yLeg0 = top - 0.75, yLeg1 = - legDrop;
	add( 'p', extrudeProfile( foil( 0.34, yLeg0, yLeg1, - 0.32 ), 0.1 ), { color: 0x131416, rough: 0.35 } );
	// anti-ventilation plate
	add( 'p', roundedBox( 0.36, 0.014, 0.42, 0.006, 1 ).applyMatrix4( mat4( 0, yLeg1 + 0.16, - 0.2 ) ), { color: 0x131416, rough: 0.35 } );
	// gear case torpedo and skeg
	const [ torp, ta ] = superLoft( ( u ) => {

		const z = mix( - 0.48, 0.0, u );
		const k = Math.pow( Math.sin( Math.min( 1, u / 0.2 ) * Math.PI / 2 ), 0.7 ) * ( 1 - 0.4 * smooth( 0.8, 1, u ) );
		return { z, cx: 0, cy: yLeg1, a: 0.07 * k + 0.004, b: 0.07 * k + 0.004, n: 2 };

	}, { rows: 14, cols: 10, capEnd: true } );
	add( 'p', [ torp, mirrorX( torp ), ta, ta && mirrorX( ta ) ], { color: 0x131416, rough: 0.35 } );
	add( 'p', extrudeProfile( [ [ yLeg1 - 0.03, - 0.05 ], [ yLeg1 - 0.03, - 0.36 ], [ yLeg1 - 0.26, - 0.3 ], [ yLeg1 - 0.22, - 0.18 ] ], 0.02 ), { color: 0x131416, rough: 0.35 } );
	const prop = { geo: mergeParts( propeller( 0.18, 3 ), { color: 0xc8ccd0, rough: 0.12, metal: 1, pattern: PAT.chrome } ), pos: new Vector3( 0, yLeg1, - 0.52 ) };
	return { kit, prop };

}

// a sterndrive leg (Bravo style): gear housing at the transom, the leg, plate, torpedo, twin props
function sterndrive( legDrop = 0.6 ) {

	const { kit, add } = newKit();
	add( 'p', roundedBox( 0.3, 0.3, 0.45, 0.08, 3 ).applyMatrix4( mat4( 0, 0.05, - 0.25 ) ), { color: 0x121314, rough: 0.3 } );
	add( 'p', extrudeProfile( foil( 0.36, - 0.08, - legDrop, - 0.25 ), 0.11 ), { color: 0x121314, rough: 0.3 } );
	add( 'p', roundedBox( 0.42, 0.014, 0.5, 0.006, 1 ).applyMatrix4( mat4( 0, - legDrop + 0.16, - 0.28 ) ), { color: 0x121314, rough: 0.3 } );
	const [ torp, ta ] = superLoft( ( u ) => {

		const k = Math.pow( Math.sin( Math.min( 1, u / 0.2 ) * Math.PI / 2 ), 0.7 );
		return { z: mix( - 0.55, - 0.05, u ), cx: 0, cy: - legDrop, a: 0.075 * k + 0.004, b: 0.075 * k + 0.004, n: 2 };

	}, { rows: 12, cols: 10, capEnd: true } );
	add( 'p', [ torp, mirrorX( torp ), ta, ta && mirrorX( ta ) ], { color: 0x121314, rough: 0.3 } );
	const props = mergeParts( [ ...propeller( 0.17, 4, { len: 0.1 } ), ...propeller( 0.155, 3, { len: 0.1 } ).map( ( g ) => g.applyMatrix4( mat4( 0, 0, - 0.12 ) ) ) ], { color: 0xc8ccd0, rough: 0.12, metal: 1, pattern: PAT.chrome } );
	return { kit, prop: { geo: props, pos: new Vector3( 0, - legDrop, - 0.6 ) } };

}

// a streamlined strut profile in the y-z plane: chord c, from y0 down to y1, leading edge at z = zl + c/2
function foil( c, y0, y1, zMid ) {

	// a strut: a quad with rounded front, as a closed side outline: top edge front->back, bottom back->front
	return [ [ y0, zMid + c / 2 ], [ y0, zMid - c / 2 ], [ y1, zMid - c / 2 + 0.06 ], [ y1, zMid + c / 2 - 0.02 ] ];

}

function mergeParts( geos, opts ) {

	const k = new GeoKit();
	for ( const g of geos ) if ( g ) k.add( 'p', g, opts );
	return k.merged( 'p' );

}

// the hull strips of a lines object, painted the usual way
function addHull( add, lines, { n = 80, rail = { out: 0.03, up: 0.04 }, railMat = { color: 0xc0c4c8, rough: 0.15, metal: 1, pattern: PAT.chrome }, xOff = 0, topMat = { color: WHITE, rough: 0.25, pattern: PAT.hull } } = {} ) {

	// (the same density as the skis: ~1.5x the stations asked for, 16 points across the bottom, 12 up the sides)
	const { strips, T } = hullRows( lines, { n: Math.round( n * 1.5 ), nBottom: 16, nTop: 12, rail } );
	const shift = ( geos ) => xOff ? geos.map( ( g ) => g.translate( xOff, 0, 0 ) ) : geos;
	add( 'body', shift( stripGeometry( strips.bottom ) ), { color: WHITE, rough: 0.3, pattern: PAT.bottom } );
	add( 'body', shift( stripGeometry( strips.lip ) ), { color: WHITE, rough: 0.3, pattern: PAT.bottom } );
	add( 'body', shift( stripGeometry( strips.topsides ) ), topMat );
	if ( rail ) add( 'body', shift( stripGeometry( strips.rail ) ), railMat );
	return { strips, T };

}

function hullOnlyGeo( strips, xOffs = [ 0 ] ) {

	const k = new GeoKit();
	for ( const x of xOffs ) for ( const key of [ 'bottom', 'lip', 'topsides' ] ) for ( const g of stripGeometry( strips[ key ] ) ) k.add( 'h', x ? g.translate( x, 0, 0 ) : g, {} );
	return k.merged( 'h' );

}

// deck hardware: stainless pull-up cleats, chrome exhaust tips through the transom, louvred side vents,
// grab rails beside a cockpit
function cleat( add, x, y, z, yaw = 0 ) {

	add( 'body', roundedBox( 0.05, 0.02, 0.07, 0.008, 1 ).applyMatrix4( mat4( x, y + 0.01, z, 0, yaw, 0 ) ), { color: 0xc8ccd0, rough: 0.12, metal: 1, pattern: PAT.chrome } );
	add( 'body', roundedBox( 0.03, 0.025, 0.2, 0.01, 2 ).applyMatrix4( mat4( x, y + 0.035, z, 0, yaw, 0 ) ), { color: 0xc8ccd0, rough: 0.12, metal: 1, pattern: PAT.chrome } );

}

function exhausts( add, lines, xs, y ) {

	for ( const x of xs ) {

		add( 'body', cylinder( 0.075, 0.075, 0.12, 18, 1, true ).applyMatrix4( mat4( x, y, lines.zAft - 0.04, Math.PI / 2 ) ), { color: 0xd0d4d8, rough: 0.1, metal: 1, pattern: PAT.chrome } );
		add( 'body', cylinder( 0.06, 0.06, 0.02, 18 ).applyMatrix4( mat4( x, y, lines.zAft - 0.02, Math.PI / 2 ) ), { color: 0x0a0a0a, rough: 0.9 } );

	}

}

function sideVents( add, lines, t, n = 4 ) {

	for ( const s of [ 1, - 1 ] ) for ( let i = 0; i < n; i ++ ) {

		const tt = t + i * 0.012, z = lines.zAt( tt );
		const x = lines.sheerX( tt ) + 0.002, y = lines.sheerY( tt ) - 0.12;
		add( 'body', box( 0.012, 0.05, 0.12 ).applyMatrix4( mat4( s * x, y, z, 0, 0, s * 0.15 ) ), { color: 0x0b0b0c, rough: 0.6 } );

	}

}

function grabRail( add, x, y, z0, z1 ) {

	add( 'body', tube( [ [ x, y, z0 ], [ x, y + 0.12, z0 + 0.06 ], [ x, y + 0.12, z1 - 0.06 ], [ x, y, z1 ] ], 0.014, 10 ), { color: 0xc8ccd0, rough: 0.12, metal: 1, pattern: PAT.chrome } );

}

// ================================================================ bass boat

function buildBass( def, lines ) {

	const { kit, add } = newKit();
	const glass = newKit();
	const { strips, T } = addHull( add, lines, { n: 80, rail: { out: 0.03, up: 0.035 } } );
	const parts = {}, anchors = {};
	const cock0 = 0.3, cock1 = 0.56, depth = 0.38;
	const D = deckRows( lines, T, ( t ) => {

		const xs = lines.sheerX( t ), ys = lines.sheerY( t );
		const top = ys + 0.035;
		const gw = Math.max( 0.001, xs - mix( 0.02, 0.14, Math.min( 1, xs / 0.4 ) ) );
		const k = smooth( cock0, cock0 + 0.03, t ) * ( 1 - smooth( cock1 - 0.03, cock1, t ) );
		const rear = 0.05 * ( 1 - smooth( 0.24, 0.27, t ) );
		const floorY = top - depth * k + rear;
		const p = deckProfile( xs, top, gw, floorY, k, 0.03 * ( 1 - k ) );
		return p;

	} );
	add( 'body', stripGeometry( D.gunwale ), { color: WHITE, rough: 0.25, pattern: PAT.deck } );
	add( 'body', stripGeometry( D.inner, { heal: true } ), { color: CARPET, rough: 0.9, pattern: PAT.fabric } );
	const ring = [ ...strips.bottom[ 0 ], ...strips.lip[ 0 ].slice( 1 ), ...strips.topsides[ 0 ].slice( 1 ), ...strips.rail[ 0 ].slice( 1 ), ...D.gunwale[ 0 ].slice( 1 ), ...D.inner[ 0 ].slice( 1 ) ];
	add( 'body', transomCap( ring ), { color: WHITE, rough: 0.3, pattern: PAT.bottom } );

	const zc = lines.zAt( ( cock0 + cock1 ) / 2 ), floorY = lines.sheerY( 0.45 ) + 0.035 - depth;
	// consoles: driver (starboard, -x) and passenger (port)
	for ( const s of [ - 1, 1 ] ) {

		const x = s * 0.58, z = lines.zAt( cock1 - 0.04 ) - 0.32;
		add( 'body', roundedBox( 0.56, 0.62, 0.62, 0.08, 3 ).applyMatrix4( mat4( x, floorY + 0.31, z ) ), { color: WHITE, rough: 0.25, pattern: PAT.deck } );
		add( 'body', roundedBox( 0.5, 0.05, 0.36, 0.02, 2 ).applyMatrix4( mat4( x, floorY + 0.66, z - 0.12, - 0.45 ) ), { color: 0x101112, rough: 0.3, pattern: PAT.carbon } );
		if ( s < 0 ) {

			add( 'body', box( 0.36, 0.005, 0.16 ).applyMatrix4( mat4( x, floorY + 0.69, z - 0.1, - 0.45 ) ), { color: 0x050505, rough: 0.1, pattern: PAT.lcd } );
			const wheel = steeringWheel( 0.17 );
			add( 'body', wheel.map( ( g ) => g.applyMatrix4( mat4( x, floorY + 0.68, z - 0.38, 0.35 ) ) ), { color: 0x151515, rough: 0.4 } );
			anchors.wheel = new Vector3( x, floorY + 0.68, z - 0.38 );

		}

		// wrap-around screen
		glass.add( 'g', windscreen( 0.3, 0.26, z + 0.24, floorY + 0.62, 0.7, 0.1, 12 ).translate( x, 0, 0 ), {} );

	}

	// bucket seats
	const seatZ = zc - 0.55;
	bucketSeat( add, - 0.58, floorY, seatZ );
	bucketSeat( add, 0.58, floorY, seatZ );
	anchors.seat = new Vector3( - 0.58, floorY + 0.49, seatZ + 0.02 );
	anchors.footY = floorY;
	// rear deck jump seat back and bow trolling motor (stowed)
	add( 'body', roundedBox( 1.1, 0.3, 0.12, 0.05, 3 ).applyMatrix4( mat4( 0, lines.sheerY( 0.2 ) + 0.22, lines.zAt( 0.2 ), - 0.15 ) ), { color: WHITE, rough: 0.45, pattern: PAT.vinyl, anim: TINT.trim } );
	const bz = lines.zAt( 0.86 ), by = lines.sheerY( 0.86 ) + 0.07;
	add( 'body', roundedBox( 0.22, 0.12, 0.3, 0.04, 2 ).applyMatrix4( mat4( 0.15, by + 0.06, bz ) ), { color: BLACK, rough: 0.4 } );
	add( 'body', tube( [ [ 0.15, by + 0.05, bz - 0.15 ], [ 0.15, by + 0.05, bz - 1.25 ] ], 0.022, 8 ), { color: 0x2a2c2e, rough: 0.3, metal: 1, pattern: PAT.alu } );
	add( 'body', roundedBox( 0.12, 0.1, 0.3, 0.04, 2 ).applyMatrix4( mat4( 0.15, by + 0.05, bz - 1.35 ) ), { color: BLACK, rough: 0.4 } );
	// nav light posts, cleats
	for ( const s of [ 1, - 1 ] ) for ( const t of [ 0.08, 0.92 ] ) add( 'body', box( 0.12, 0.025, 0.04 ).applyMatrix4( mat4( s * ( lines.sheerX( t ) - 0.08 ), lines.sheerY( t ) + 0.05, lines.zAt( t ) ) ), { color: 0xc0c4c8, rough: 0.15, metal: 1, pattern: PAT.chrome } );

	navLights( add, lines, { t: 0.92, inset: 0.1, lift: 0.04, sternT: 0.06 } );
	// jack plate + outboard
	const ty = lines.sheerY( 0 ), kz = lines.zAft;
	add( 'body', roundedBox( 0.3, 0.32, 0.2, 0.03, 2 ).applyMatrix4( mat4( 0, ty - 0.18, kz - 0.1 ) ), { color: 0x2a2c2e, rough: 0.3, metal: 1, pattern: PAT.alu } );
	const ob = outboard( 0.95, ( ty - 0.05 ) - lines.keelY( 0 ) + 0.1, { cowlColor: 0x0b0c0e } );
	const drivePivot = new Vector3( 0, ty - 0.05, kz - 0.22 );
	// the outboard's geometry is relative to its pivot: drop it so the torpedo sits below the keel
	parts.drives = [ { kit: ob.kit, pivot: drivePivot, maxTurn: 0.5, prop: ob.prop } ];
	anchors.nozzle = new Vector3( 0, ob.prop.pos.y + drivePivot.y, drivePivot.z - 0.5 );
	anchors.rooster = anchors.nozzle.clone().add( new Vector3( 0, 0.05, - 0.1 ) );
	anchors.helmEye = new Vector3( - 0.58, floorY + 1.25, seatZ );
	return finish( kit, glass, parts, anchors, lines, strips, def, { numT: 0.7, numH: 0.26, crew: [ { pose: 'drive', anchors: {} } ] } );

}

// ================================================================ offshore stepped V

function buildOffshore( def, lines ) {

	const { kit, add } = newKit();
	const glass = newKit();
	const { strips, T } = addHull( add, lines, { n: 96, rail: { out: 0.035, up: 0.04 }, railMat: { color: BLACK, rough: 0.6, pattern: PAT.rubber } } );
	const parts = {}, anchors = {};
	const c0 = 0.24, c1 = 0.46, depth = 0.62;
	const D = deckRows( lines, T, ( t ) => {

		const xs = lines.sheerX( t ), ys = lines.sheerY( t );
		const top = ys + 0.04;
		const gw = Math.max( 0.001, xs - mix( 0.02, 0.16, Math.min( 1, xs / 0.4 ) ) );
		const k = smooth( c0, c0 + 0.02, t ) * ( 1 - smooth( c1 - 0.02, c1, t ) );
		const hatch = 0.1 * ( 1 - smooth( c0 - 0.03, c0, t ) );
		const crown = ( 0.14 * smooth( c1, c1 + 0.08, t ) + hatch ) * ( 1 - k );
		return deckProfile( xs, top, gw, top - depth * k, k, crown, 8 );

	} );
	add( 'body', stripGeometry( D.gunwale ), { color: WHITE, rough: 0.25, pattern: PAT.deck } );
	add( 'body', stripGeometry( D.inner, { heal: true } ), { color: WHITE, rough: 0.25, pattern: PAT.deck } );
	const ring = [ ...strips.bottom[ 0 ], ...strips.lip[ 0 ].slice( 1 ), ...strips.topsides[ 0 ].slice( 1 ), ...strips.rail[ 0 ].slice( 1 ), ...D.gunwale[ 0 ].slice( 1 ), ...D.inner[ 0 ].slice( 1 ) ];
	add( 'body', transomCap( ring ), { color: WHITE, rough: 0.3, pattern: PAT.bottom } );

	// cockpit: a non-skid sole and padded bolsters, the dash under a wrap-around screen
	const zA = lines.zAt( c0 + 0.03 ), zB = lines.zAt( c1 - 0.03 );
	const floorY = lines.sheerY( 0.35 ) + 0.04 - depth;
	const halfW = lines.sheerX( 0.35 ) - 0.2;
	add( 'body', box( halfW * 2, 0.012, zB - zA ).applyMatrix4( mat4( 0, floorY + 0.006, ( zA + zB ) / 2 ) ), { color: 0x2c2e31, rough: 0.85, pattern: PAT.nonskid } );
	for ( const s of [ 1, - 1 ] ) add( 'body', roundedBox( 0.08, depth * 0.8, zB - zA, 0.03, 2 ).applyMatrix4( mat4( s * ( halfW + 0.02 ), floorY + depth * 0.45, ( zA + zB ) / 2 ) ), { color: WHITE, rough: 0.45, pattern: PAT.vinyl, anim: TINT.trim } );
	const dashZ = zB - 0.1;
	add( 'body', roundedBox( halfW * 2, 0.32, 0.3, 0.06, 3 ).applyMatrix4( mat4( 0, floorY + depth + 0.06, dashZ, - 0.35 ) ), { color: 0x0f1012, rough: 0.3, pattern: PAT.carbon } );
	for ( const s of [ 1, - 1 ] ) add( 'body', box( 0.3, 0.004, 0.16 ).applyMatrix4( mat4( s * 0.38, floorY + depth + 0.2, dashZ - 0.04, - 0.35 ) ), { color: 0x050505, rough: 0.1, pattern: PAT.lcd } );
	add( 'body', steeringWheel( 0.18 ).map( ( g ) => g.applyMatrix4( mat4( 0.38, floorY + depth + 0.12, dashZ - 0.28, 0.4 ) ) ), { color: 0x151515, rough: 0.4 } );
	anchors.wheel = new Vector3( 0.38, floorY + depth + 0.12, dashZ - 0.28 );
	// throttle quadrant
	add( 'body', roundedBox( 0.14, 0.12, 0.2, 0.03, 2 ).applyMatrix4( mat4( - 0.36, floorY + depth + 0.15, dashZ - 0.3 ) ), { color: 0x2a2c2e, rough: 0.3, metal: 1, pattern: PAT.alu } );
	for ( const s of [ 1, - 1 ] ) add( 'body', tube( [ [ - 0.36 + s * 0.03, floorY + depth + 0.2, dashZ - 0.32 ], [ - 0.36 + s * 0.03, floorY + depth + 0.38, dashZ - 0.25 ] ], 0.012, 6, { capEnd: true } ), { color: 0xc8ccd0, rough: 0.15, metal: 1, pattern: PAT.chrome } );
	glass.add( 'g', windscreen( halfW + 0.12, 0.38, zB + 0.12, lines.sheerY( c1 ) + 0.06, 0.95, 0.5, 24 ), {} );
	// screen frame (top edge)
	const fr = [];
	for ( let j = 0; j <= 24; j ++ ) {

		const u = j / 24 * 2 - 1;
		fr.push( [ u * ( halfW + 0.12 ) * 0.94, lines.sheerY( c1 ) + 0.06 + 0.38, zB + 0.12 - 0.5 * u * u - 0.38 * Math.tan( 0.95 ) ] );

	}

	add( 'body', tube( fr, 0.014, 6 ), { color: BLACK, rough: 0.4 } );
	// bolsters: driver (port) and throttleman (starboard)
	const bz = zA + ( zB - zA ) * 0.45;
	bolster( add, 0.38, floorY, bz );
	bolster( add, - 0.38, floorY, bz );
	anchors.seat = new Vector3( 0.38, floorY + 0.78, bz + 0.02 );
	anchors.footY = floorY;
	// the engine hatch scoops and a grab rail
	for ( const s of [ 1, - 1 ] ) {

		const sz = lines.zAt( 0.12 ), sy = lines.sheerY( 0.12 ) + 0.14;
		add( 'body', roundedBox( 0.36, 0.14, 0.9, 0.05, 3 ).applyMatrix4( mat4( s * 0.5, sy, sz ) ), { color: 0x0f1012, rough: 0.3, pattern: PAT.carbon } );
		add( 'body', box( 0.28, 0.08, 0.02 ).applyMatrix4( mat4( s * 0.5, sy + 0.02, sz + 0.455 ) ), { color: 0x050505, rough: 0.8 } );

	}

	// hardware: bow and stern cleats, grab rails along the cockpit, exhaust tips, engine-room vents
	for ( const s of [ 1, - 1 ] ) {

		cleat( add, s * ( lines.sheerX( 0.9 ) - 0.12 ), lines.sheerY( 0.9 ) + 0.06, lines.zAt( 0.9 ) );
		cleat( add, s * ( lines.sheerX( 0.05 ) - 0.15 ), lines.sheerY( 0.05 ) + 0.04, lines.zAt( 0.05 ) );
		grabRail( add, s * ( halfW + 0.1 ), lines.sheerY( 0.35 ) + 0.04, zA + 0.3, zB - 0.4 );

	}

	exhausts( add, lines, [ 0.55, 0.85, - 0.55, - 0.85 ], lines.sheerY( 0 ) - 0.32 );
	sideVents( add, lines, 0.1, 5 );
	navLights( add, lines, { t: 0.82, inset: 0.12, lift: 0.04, sternT: 0.04 } );

	// twin sterndrives
	const ty = lines.sheerY( 0 ) - 0.45, kz = lines.zAft;
	parts.drives = [];
	for ( const s of [ 1, - 1 ] ) {

		const sd = sterndrive( - lines.keelY( 0 ) + ty + 0.05 );
		parts.drives.push( { kit: sd.kit, pivot: new Vector3( s * 0.48, ty, kz - 0.05 ), maxTurn: 0.4, prop: sd.prop } );

	}

	anchors.nozzle = new Vector3( 0, lines.keelY( 0 ) - 0.05, kz - 0.65 );
	anchors.rooster = anchors.nozzle.clone().add( new Vector3( 0, 0.1, - 0.2 ) );
	anchors.helmEye = new Vector3( 0.38, floorY + 1.62, bz + 0.1 );
	return finish( kit, glass, parts, anchors, lines, strips, def, { numT: 0.74, numH: 0.42, crew: [ { pose: 'drive', anchors: {} }, { pose: 'drive', anchors: { seat: new Vector3( - 0.38, floorY + 0.78, bz + 0.02 ), wheel: new Vector3( - 0.36, floorY + depth + 0.26, dashZ - 0.36 ) } } ] } );

}

// ================================================================ offshore catamaran

function buildCat( def, lines ) {

	const { kit, add } = newKit();
	const glass = newKit();
	const parts = {}, anchors = {};
	const p = def.hull;
	const sw = ( p.B / 2 - p.tunnel ); // sponson width
	const xc = p.tunnel + sw / 2;
	// each sponson is a narrow mono hull, floated on half the weight
	const sp = new CraftLines( { ...p, B: sw, tunnel: 0, pad: 0, transomFrac: 0.92, tMax: 0.5, bowPow: 1.4, bowRound: 1.0, chineFrac0: 0.7, chineFrac1: 0.5, strakes: 1 } );
	sp.solveFlotation( def.mass / 2 );
	let stripsAll = null;
	for ( const s of [ 1, - 1 ] ) {

		const { strips } = addHull( add, sp, { n: 90, rail: null, xOff: s * xc } );
		stripsAll = strips;

	}

	// the deck: one surface from sponson sheer to sponson sheer, the tunnel roof under it, the bows split
	const T = stations( 90 );
	const deck = [], roof = [];
	for ( const t of T ) {

		const z = sp.zAt( t );
		const xo = xc + sp.sheerX( t ), xi = xc - sp.sheerX( t );
		const ys = sp.sheerY( t ) + 0.02;
		const split = smooth( 0.82, 0.9, t ); // the bows are separate forward
		const crown = 0.22 * ( 1 - split ) * ( 1 - smooth( 0.0, 0.05, 0.05 - t ) );
		const row = [];
		const N = 14;
		for ( let i = 0; i <= N; i ++ ) {

			const u = i / N; // 0 outer sheer .. 1 centreline
			const x = mix( xo, 0, u );
			// over the tunnel the deck dips to the roof where the bows split
			const overTunnel = smooth( xi + 0.05, xi - 0.1, x );
			let y = ys + crown * Math.sin( u * Math.PI / 2 );
			y = mix( y, sp.sheerY( t ) - 0.35, overTunnel * split );
			row.push( [ Math.max( 0, x ), y, z ] );

		}

		row[ N ][ 0 ] = 0;
		deck.push( row );
		// tunnel roof (seen from below / the side): from the inner sponson top to the centre
		const ry = sp.sheerY( t ) - 0.42; // (under the deck's dip between the bows)
		roof.push( [ [ xi, ry - 0.0, z ], [ xi * 0.5, ry + 0.05, z ], [ 0, ry + 0.07, z ] ] );

	}

	add( 'body', stripGeometry( deck, { heal: true } ), { color: WHITE, rough: 0.25, pattern: PAT.deck } );
	add( 'body', stripGeometry( roof ).map( ( g ) => g ), { color: 0x16171a, rough: 0.5 } );
	// sponson inner faces up to the roof: a skirt along the inner sheer
	const skirt = T.map( ( t ) => {

		const z = sp.zAt( t ), xi = xc - sp.sheerX( t ) * 0.98;
		return [ [ xi, sp.sheerY( t ), z ], [ xi, sp.sheerY( t ) - 0.34, z ] ];

	} );
	add( 'body', stripGeometry( skirt ), { color: WHITE, rough: 0.25, pattern: PAT.hull } );
	// transom
	add( 'body', box( p.B - 0.1, 0.4, 0.04 ).applyMatrix4( mat4( 0, sp.sheerY( 0 ) - 0.16, sp.zAft + 0.02 ) ), { color: WHITE, rough: 0.3, pattern: PAT.bottom } );

	// the canopy: a fighter-style capsule, carbon frame, glass on top
	const cz0 = sp.zAt( 0.36 ), cz1 = sp.zAt( 0.66 ), cy = sp.sheerY( 0.5 ) + 0.18;
	const canopyFn = ( u ) => {

		const k = Math.sin( Math.min( 1, u / 0.35 ) * Math.PI / 2 ) * ( 1 - 0.7 * smooth( 0.6, 1, u ) );
		return { z: mix( cz0, cz1, u ), cx: 0, cy, a: 0.12 + 0.62 * k, b: 0.08 + 0.42 * k, n: 2.3, bottomFlat: 0.05 };

	};

	const [ can ] = superLoft( canopyFn, { rows: 30, cols: 16 } );
	healCentreline( can );
	// the lower half of the canopy is the carbon tub, the upper glass
	const split = ( g, keepTop ) => {

		const pos = g.attributes.position.array, idx = g.index.array, keep = [];
		for ( let t = 0; t < idx.length; t += 3 ) {

			const yc = ( pos[ idx[ t ] * 3 + 1 ] + pos[ idx[ t + 1 ] * 3 + 1 ] + pos[ idx[ t + 2 ] * 3 + 1 ] ) / 3;
			if ( ( yc > cy + 0.08 ) === keepTop ) keep.push( idx[ t ], idx[ t + 1 ], idx[ t + 2 ] );

		}

		const c = g.clone();
		c.setIndex( keep );
		return c;

	};

	add( 'body', [ split( can, false ), mirrorX( split( can, false ) ) ], { color: 0x0f1012, rough: 0.3, pattern: PAT.carbon } );
	glass.add( 'g', split( can, true ), {} );
	glass.add( 'g', mirrorX( split( can, true ) ), {} );
	// canopy frame hoops
	for ( const u of [ 0.18, 0.45, 0.72 ] ) {

		const s = canopyFn( u );
		const pts = [];
		for ( let j = 0; j <= 16; j ++ ) {

			const th = - 0.15 + ( Math.PI + 0.3 ) * j / 16;
			pts.push( [ Math.cos( th ) * s.a * 1.01, s.cy + Math.max( 0.08, Math.sin( th ) ) * s.b * 1.01, s.z ] );

		}

		add( 'body', tube( pts, 0.015, 6 ), { color: 0x0f1012, rough: 0.3, pattern: PAT.carbon } );

	}

	anchors.seat = new Vector3( 0.32, cy - 0.04, sp.zAt( 0.5 ) - 0.2 );
	anchors.wheel = new Vector3( 0.32, cy + 0.38, sp.zAt( 0.5 ) + 0.34 );
	anchors.footY = cy - 0.35;
	// engine hatches with intakes behind the canopy
	for ( const s of [ 1, - 1 ] ) {

		add( 'body', roundedBox( 0.5, 0.2, 2.2, 0.08, 3 ).applyMatrix4( mat4( s * 0.55, sp.sheerY( 0.2 ) + 0.28, sp.zAt( 0.2 ) ) ), { color: WHITE, rough: 0.25, pattern: PAT.cowl, anim: TINT.secondary } );
		add( 'body', box( 0.36, 0.12, 0.03 ).applyMatrix4( mat4( s * 0.55, sp.sheerY( 0.2 ) + 0.32, sp.zAt( 0.2 ) + 1.1 ) ), { color: 0x050505, rough: 0.8 } );

	}

	// the wing on twin fins at the stern
	const wy = sp.sheerY( 0.05 ) + 0.95, wz = sp.zAt( 0.04 );
	for ( const s of [ 1, - 1 ] ) add( 'body', extrudeProfile( [ [ sp.sheerY( 0.05 ), wz + 0.5 ], [ sp.sheerY( 0.05 ), wz - 0.3 ], [ wy, wz - 0.5 ], [ wy, wz - 0.05 ] ], 0.05 ).map( ( g ) => g.translate( s * 1.15, 0, 0 ) ), { color: WHITE, rough: 0.25, pattern: PAT.hull } );
	add( 'body', wing( 2.9, 0.62, 0.07 ).map( ( g ) => g.applyMatrix4( mat4( 0, wy + 0.02, wz - 0.25, 0.08 ) ) ), { color: 0x0f1012, rough: 0.3, pattern: PAT.carbon } );

	// hardware: cleats on the sponson bows and quarters, exhaust tips in the transom
	for ( const s of [ 1, - 1 ] ) {

		cleat( add, s * xc, sp.sheerY( 0.88 ) + 0.03, sp.zAt( 0.88 ) );
		cleat( add, s * ( xc + 0.25 ), sp.sheerY( 0.06 ) + 0.03, sp.zAt( 0.06 ) );

	}

	exhausts( add, sp, [ 0.35, 0.75, - 0.35, - 0.75 ], sp.sheerY( 0 ) - 0.25 );
	navLights( add, sp, { t: 0.8, inset: 0, lift: 0.02, stern: false, xFn: ( t ) => xc + sp.sheerX( t ) - 0.06 } );

	// twin surface drives: a shaft strut out of the transom, the cleaver prop half out of the water, a rudder
	parts.drives = [];
	for ( const s of [ 1, - 1 ] ) {

		const { kit: dk, add: da } = newKit();
		da( 'p', roundedBox( 0.16, 0.16, 0.7, 0.05, 2 ).applyMatrix4( mat4( 0, 0, - 0.35 ) ), { color: 0x9ea3a8, rough: 0.25, metal: 1, pattern: PAT.alu } );
		da( 'p', box( 0.02, 0.45, 0.32 ).applyMatrix4( mat4( 0, - 0.2, - 0.95 ) ), { color: 0x9ea3a8, rough: 0.25, metal: 1, pattern: PAT.alu } );
		const prop = { geo: mergeParts( propeller( 0.24, 5, { cleaver: true, len: 0.12 } ), { color: 0xc8ccd0, rough: 0.12, metal: 1, pattern: PAT.chrome } ), pos: new Vector3( 0, 0, - 0.72 ) };
		parts.drives.push( { kit: dk, pivot: new Vector3( s * xc, sp.keelY( 0 ) + 0.18, sp.zAft - 0.02 ), maxTurn: 0.3, prop } );

	}

	anchors.nozzle = new Vector3( 0, sp.keelY( 0 ) + 0.1, sp.zAft - 0.8 );
	anchors.rooster = anchors.nozzle.clone();
	anchors.roosters = [ new Vector3( xc, sp.keelY( 0 ) + 0.15, sp.zAft - 0.8 ), new Vector3( - xc, sp.keelY( 0 ) + 0.15, sp.zAft - 0.8 ) ];
	anchors.helmEye = new Vector3( 0.32, cy + 0.7, sp.zAt( 0.5 ) - 0.05 );
	anchors.bowSpray = sponsonSpray( sp, xc, 0 );
	const hull = hullOnlyGeo( stripsAll, [ xc, - xc ] );
	return finish( kit, glass, parts, anchors, sp, null, def, { hull, numT: 0.62, numH: 0.4, crew: [ { pose: 'drive', anchors: {} }, { pose: 'drive', anchors: { seat: new Vector3( - 0.32, cy - 0.04, sp.zAt( 0.5 ) - 0.2 ), wheel: new Vector3( - 0.32, cy + 0.32, sp.zAt( 0.5 ) + 0.3 ) } } ] } );

}

// a wing (an airfoil section extruded along x): span, chord, thickness
function wing( span, chord, th ) {

	const prof = [];
	const n = 12;
	for ( let i = 0; i <= n; i ++ ) {

		const u = i / n;
		const y = th * 0.5 * ( 1.4845 * Math.sqrt( u ) - 0.63 * u - 1.758 * u * u + 1.4215 * u ** 3 - 0.5075 * u ** 4 ) * 2;
		prof.push( [ y, chord * ( 0.5 - u ) ] );

	}

	for ( let i = n - 1; i > 0; i -- ) {

		const u = i / n;
		const y = - th * 0.25 * ( 1.4845 * Math.sqrt( u ) - 0.63 * u - 1.758 * u * u + 1.4215 * u ** 3 - 0.5075 * u ** 4 ) * 2;
		prof.push( [ y, chord * ( 0.5 - u ) ] );

	}

	return extrudeProfile( prof, span );

}

// ================================================================ unlimited hydroplane

function buildHydro( def, lines ) {

	const { kit, add } = newKit();
	const glass = newKit();
	const parts = {}, anchors = {};
	const L = def.hull.L;
	const zA = - L / 2, zB = L / 2;
	// forward sponsons: narrow mono hulls on the pickle-fork wing
	const sp = new CraftLines( { L: 4.2, B: 0.72, tMax: 0.45, transomFrac: 0.92, bowPow: 1.6, bowRound: 1.1, sheerY0: 0.42, sheerYm: 0.45, sheerY1: 0.6, keelY: - 0.12, rocker0: 0.5, stemY: 0.3, deadrise0: 6, deadrise1: 20, chineFrac0: 0.92, chineFrac1: 0.75, strakes: 0, flare: 1.1 } );
	sp.solveFlotation( def.mass * 0.3 );
	const xc = def.hull.B / 2 - 0.36, spZ = zB - 2.1;
	let spStrips = null;
	for ( const s of [ 1, - 1 ] ) {

		const { strips } = addHull( add, sp, { n: 70, rail: null, xOff: s * xc } );
		spStrips = strips;
		// sponson deck
		const deck = stations( 70 ).map( ( t ) => {

			const z = sp.zAt( t ), xs = sp.sheerX( t ), y = sp.sheerY( t );
			return [ [ xs, y, z ], [ xs * 0.5, y + 0.05, z ], [ 0, y + 0.06, z ] ];

		} );
		add( 'body', stripGeometry( deck, { heal: true } ).map( ( g ) => g.translate( s * xc, 0, 0 ) ), { color: WHITE, rough: 0.25, pattern: PAT.deck } );

	}

	// move the sponsons forward: everything so far
	const body0 = kit.buckets.get( 'body' );
	for ( const g of body0 ) g.translate( 0, 0, spZ );

	// the pickle-fork wing: a flat deck from sponson to sponson, swept forward edge
	const wingRows = [];
	for ( let i = 0; i <= 20; i ++ ) {

		const z = mix( spZ - 1.9, spZ + 1.2, i / 20 );
		const fork = smooth( spZ + 0.2, spZ + 1.2, z ); // the fork opens toward the bow
		const xIn = mix( 0, xc - 0.2, fork );
		const y = 0.48 + 0.03 * Math.sin( i / 20 * Math.PI );
		wingRows.push( [ [ xc - 0.3, y, z ], [ mix( xIn, xc - 0.3, 0.5 ), y + 0.02, z ], [ xIn, y + 0.03, z ] ] );

	}

	for ( const s of [ 1, - 1 ] ) {

		const rows = wingRows.map( ( r ) => r.map( ( [ x, y, z ] ) => [ s * x, y, z ] ) );
		const g = gridSurface( rows, { flip: s > 0 } );
		const under = gridSurface( rows.map( ( r ) => r.map( ( [ x, y, z ] ) => [ x, y - 0.06, z ] ) ), { flip: s < 0 } );
		add( 'body', [ g ], { color: WHITE, rough: 0.25, pattern: PAT.deck } );
		add( 'body', [ under ], { color: 0x15161a, rough: 0.5 } );

	}

	// the centre body: from the fork back to the transom, flat-bottomed (the afterplane rides on it)
	const bodyFn = ( u ) => {

		const z = mix( zA, spZ + 1.3, u );
		const nose = smooth( 1.0, 0.8, u );
		return { z, cx: 0, cy: 0.42, a: 0.55 * ( 0.6 + 0.4 * nose ) * ( 0.75 + 0.25 * smooth( 0, 0.15, u ) ), b: 0.36 * ( 0.4 + 0.6 * nose ), n: 3.0, bottomFlat: 0.95 };

	};

	const [ bodyG, bodyCap ] = superLoft( bodyFn, { rows: 40, cols: 18, capStart: true } );
	healCentreline( bodyG );
	add( 'body', [ bodyG, mirrorX( bodyG ), bodyCap, bodyCap && mirrorX( bodyCap ) ], { color: WHITE, rough: 0.25, pattern: PAT.hull } );

	// the driver's capsule forward of the engine: carbon tub with a glass canopy
	const cz0 = spZ - 1.3, cz1 = spZ + 0.6, cy = 0.62;
	const capFn = ( u ) => {

		const k = Math.sin( Math.min( 1, u / 0.4 ) * Math.PI / 2 ) * ( 1 - 0.75 * smooth( 0.55, 1, u ) );
		return { z: mix( cz0, cz1, u ), cx: 0, cy, a: 0.08 + 0.36 * k, b: 0.05 + 0.32 * k, n: 2.2, bottomFlat: 0.1 };

	};

	const [ capG ] = superLoft( capFn, { rows: 26, cols: 14 } );
	healCentreline( capG );
	glass.add( 'g', capG, {} );
	glass.add( 'g', mirrorX( capG ), {} );
	add( 'body', tube( catmull( [ [ 0, cy + 0.02, cz0 + 0.1 ], [ 0, cy + 0.33, mix( cz0, cz1, 0.4 ) ], [ 0, cy + 0.12, cz1 - 0.15 ] ], 14 ), 0.02, 6 ), { color: 0x0f1012, rough: 0.3, pattern: PAT.carbon } );
	anchors.seat = new Vector3( 0, cy - 0.12, mix( cz0, cz1, 0.35 ) );
	anchors.wheel = new Vector3( 0, cy + 0.2, mix( cz0, cz1, 0.62 ) );
	anchors.footY = cy - 0.3;

	// the turbine cowl and its intake, the exhaust stack
	const cowlFn = ( u ) => {

		const k = Math.sin( Math.min( 1, u / 0.25 ) * Math.PI / 2 ) * ( 1 - 0.3 * smooth( 0.7, 1, u ) );
		return { z: mix( zA + 0.9, cz0 - 0.05, u ), cx: 0, cy: 0.72, a: 0.1 + 0.34 * k, b: 0.08 + 0.3 * k, n: 2.6, bottomFlat: 0.4 };

	};

	const [ cowlG ] = superLoft( cowlFn, { rows: 30, cols: 14 } );
	healCentreline( cowlG );
	add( 'body', [ cowlG, mirrorX( cowlG ) ], { color: WHITE, rough: 0.2, pattern: PAT.cowl, anim: TINT.secondary } );
	add( 'body', cylinder( 0.2, 0.2, 0.2, 20, 1, true ).applyMatrix4( mat4( 0, 1.0, cz0 - 0.25, Math.PI / 2 - 0.15 ) ), { color: 0x0a0a0b, rough: 0.5, metal: 0.5 } );
	add( 'body', cylinder( 0.14, 0.17, 0.35, 16, 1, true ).applyMatrix4( mat4( 0, 0.98, zA + 0.8, - Math.PI / 2 + 0.3 ) ), { color: 0x3a3330, rough: 0.4, metal: 1, pattern: PAT.alu } );

	// the tail: vertical fin and the horizontal wing on top of it
	const finY = 0.45, finTop = 1.75;
	add( 'body', extrudeProfile( [ [ finY, zA + 1.8 ], [ finY, zA + 0.15 ], [ finTop, zA - 0.05 ], [ finTop, zA + 0.65 ] ], 0.06 ), { color: WHITE, rough: 0.25, pattern: PAT.hull } );
	add( 'body', wing( 2.6, 0.7, 0.09 ).map( ( g ) => g.applyMatrix4( mat4( 0, finTop + 0.02, zA + 0.3, 0.06 ) ) ), { color: WHITE, rough: 0.25, pattern: PAT.cowl, anim: TINT.primary } );
	for ( const s of [ 1, - 1 ] ) add( 'body', extrudeProfile( [ [ finTop - 0.2, zA + 0.55 ], [ finTop - 0.2, zA - 0.05 ], [ finTop + 0.25, zA - 0.08 ], [ finTop + 0.25, zA + 0.5 ] ], 0.03 ).map( ( g ) => g.translate( s * 1.3, 0, 0 ) ), { color: 0x0f1012, rough: 0.3, pattern: PAT.carbon } );

	// surface-piercing prop and rudder at the transom
	parts.drives = [];
	const { kit: rk, add: ra } = newKit();
	ra( 'p', extrudeProfile( [ [ 0.05, 0.05 ], [ 0.05, - 0.25 ], [ - 0.5, - 0.3 ], [ - 0.5, - 0.05 ] ], 0.025 ), { color: 0x9ea3a8, rough: 0.25, metal: 1, pattern: PAT.alu } );
	parts.drives.push( { kit: rk, pivot: new Vector3( 0.4, 0.1, zA + 0.05 ), maxTurn: 0.35 } );
	const { kit: sk, add: sa } = newKit();
	sa( 'p', roundedBox( 0.12, 0.12, 0.6, 0.04, 2 ).applyMatrix4( mat4( 0, 0, - 0.3 ) ), { color: 0x9ea3a8, rough: 0.25, metal: 1, pattern: PAT.alu } );
	const prop = { geo: mergeParts( propeller( 0.22, 3, { cleaver: true, len: 0.1 } ), { color: 0xc8ccd0, rough: 0.12, metal: 1, pattern: PAT.chrome } ), pos: new Vector3( 0, 0, - 0.65 ) };
	parts.drives.push( { kit: sk, pivot: new Vector3( 0, 0.02, zA + 0.05 ), maxTurn: 0, prop } );
	anchors.nozzle = new Vector3( 0, - 0.05, zA - 0.6 );
	anchors.rooster = new Vector3( 0, 0.0, zA - 0.7 );
	anchors.helmEye = new Vector3( 0, cy + 0.32, mix( cz0, cz1, 0.4 ) );
	anchors.bowSpray = sponsonSpray( sp, xc, spZ );
	const hull = hullOnlyGeo( spStrips, [ xc, - xc ] );
	hull.translate( 0, 0, spZ );
	return finish( kit, glass, parts, anchors, lines, null, def, {
		hull, crew: [ { pose: 'drive', anchors: {} } ],
		livery: { length: L, chineY: 0.05, sheerY: 1.8, numH: 0.5, numZ: zA + 0.8, numY: 1.15 },
	} );

}

// ================================================================ common

// bow spray points on both faces of both sponsons (sponson lines centred at x = +-xc, shifted by dz)
function sponsonSpray( sp, xc, dz ) {

	const out = [];
	for ( const t of [ 0.6, 0.72, 0.84 ] ) {

		const z = sp.zAt( t ), hb = sp.halfBeamAt( z ) + 0.02;
		for ( const s of [ 1, - 1 ] ) for ( const f of [ 1, - 1 ] ) out.push( new Vector3( s * ( xc + f * hb ), 0.05, z + dz ) );

	}

	return out;

}

function finish( kit, glass, parts, anchors, lines, strips, def, opts = {} ) {

	// the moving parts' props: nested in the drive (they turn with it, and spin)
	anchors.bowSpray = anchors.bowSpray || [];
	if ( ! anchors.bowSpray.length ) for ( const t of [ 0.55, 0.66, 0.78 ] ) {

		const z = lines.zAt( t );
		for ( const s of [ 1, - 1 ] ) anchors.bowSpray.push( new Vector3( s * ( lines.halfBeamAt( z ) + 0.02 ), 0.05, z ) );

	}

	const numT = opts.numT ?? 0.7;
	return {
		body: kit.merged( 'body' ),
		glassGeo: glass.kit ? glass.kit.merged( 'g' ) : glass.merged ? glass.merged( 'g' ) : null,
		parts, anchors,
		hull: opts.hull || ( strips ? hullOnlyGeo( strips ) : null ),
		livery: opts.livery || {
			length: lines.length,
			chineY: lines.chineY( 0.5 ),
			sheerY: lines.sheerY( 0.5 ),
			numH: opts.numH ?? 0.3,
			numZ: lines.zAt( numT ),
			numY: ( lines.chineY( numT ) + lines.sheerY( numT ) ) / 2 + 0.03,
		},
		crew: opts.crew || null,
	};

}

export function buildBoat( def, lines ) {

	switch ( def.build ) {

		case 'bass': return buildBass( def, lines );
		case 'offshore': return buildOffshore( def, lines );
		case 'cat': return buildCat( def, lines );
		case 'hydro': return buildHydro( def, lines );
		default: throw new Error( 'unknown boat build ' + def.build );

	}

}

void capPolygon; void catmull; void CHARCOAL;

// the builders' kit, shared with MoreBoats.js
export { newKit, deckRows, deckProfile, steeringWheel, windscreen, bucketSeat, bolster, propeller, outboard, sterndrive, foil, mergeParts, addHull, hullOnlyGeo, cleat, exhausts, sideVents, grabRail, wing, sponsonSpray, finish, smooth, mix, BLACK, WHITE, CARPET };
