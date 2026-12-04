import { Vector3 } from '../../engine/index.js';
import { box, roundedBox, cylinder, sphere, mat4 } from '../../world/boat/GeoKit.js';
import { superLoft, tube, mirrorX, healCentreline, extrudeProfile } from './Loft.js';
import { stripGeometry, stations } from './HullMesh.js';
import { CraftLines } from './CraftLines.js';
import { PAT, TINT } from './CraftMaterial.js';
import { navLights } from './Fittings.js';
import {
	newKit, deckRows, deckProfile, steeringWheel, windscreen, bucketSeat, propeller, outboard, mergeParts,
	addHull, hullOnlyGeo, cleat, grabRail, sponsonSpray, finish, smooth, mix, BLACK, WHITE,
} from './RaceBoats.js';
import { closeTransom, splitTris } from './MoreBoats.js';

// The boats that took the Thunderbolt hydroplane's place (v1.8), after the photographs they were drawn
// from. Every hull is a CraftLines deep-V (or flat / tunnel) lofted with its strakes, chine flats, flare
// and steps; the paint, the gelcoat clearcoat, the flake and the deck textures are the craft material's
// procedural patterns (CraftMaterial.js), so they stay sharp at any distance.
//
//   sixpack   a 40 ft stepped offshore V-bottom on six 400 hp outboards: a long foredeck, a cockpit
//             for four under a wrap-round tinted screen, a sun pad and foam-padded engine deck aft
//   supercat  a 52 ft offshore super cat: two sponsons, the tunnel, an enclosed cockpit under a low
//             glass canopy sunk into the deck, long engine hatches with NACA intakes, twin surface drives
//   hardtop   a 46 ft centre console on five outboards: a deep cockpit with foam deck pads, a helm
//             pod with three buckets, the windscreen up to a hardtop with a radar dome and spreader
//             lights, bow seating, underwater lights in the transom
//   dayboat   a 43 ft dayboat: a low, flat sheer and a plumb bow in matt paint, a T-top on sculpted
//             black legs, a sun pad aft, twin outboards
//   flatty    a blown flat-bottom drag boat: a metal-flake flat bottom, tuck-and-roll bench, and the
//             supercharged big-block out in the open with its bug-catcher scoop and chrome zoomies;
//             a surface prop and rudder (and a rooster tail you can see from shore)
//   sprint    a jet sprint boat: a welded aluminium hull, two race buckets in a gold roll cage, a
//             twin-turbo V8 in the middle, the jet unit's nozzle and reverse bucket at the transom

const CHROME = { color: 0xd0d4d8, rough: 0.1, metal: 1, pattern: PAT.chrome };
const ALU = { color: 0xb8bcc0, rough: 0.28, metal: 1, pattern: PAT.alu };
const GOLD = { color: 0xf0c050, rough: 0.28, metal: 1, pattern: PAT.chrome };
const DECK = { color: WHITE, rough: 0.25, pattern: PAT.deck };
const BOTTOM = { color: WHITE, rough: 0.3, pattern: PAT.bottom };
const CARBON = { color: 0x0f1012, rough: 0.3, pattern: PAT.carbon };
const PAD = ( tint = TINT.trim ) => ( { color: 0x9a9da2, rough: 0.9, pattern: PAT.pad, anim: tint } );
const VINYL = ( tint = TINT.trim ) => ( { color: WHITE, rough: 0.45, pattern: PAT.vinyl, anim: tint } );

// ---------------------------------------------------------------- shared pieces

// an outboard scaled up (the big V8 / V12s), its cowl narrowed by sx so a bank of them packs tight; the
// prop scales evenly (it spins)
function bigOutboard( s, sx, height, legDrop, opts ) {

	const ob = outboard( height, legDrop / s, opts );
	const geo = ob.kit.merged( 'p' ).applyMatrix4( mat4( 0, 0, 0, 0, 0, 0, sx, s, s ) );
	return { geo, prop: { geo: ob.prop.geo.applyMatrix4( mat4( 0, 0, 0, 0, 0, 0, s ) ), pos: ob.prop.pos.clone().multiplyScalar( s ) } };

}

// a bank of outboards on a set-back bracket at the transom; the roosters behind each prop
function outboardBank( add, parts, anchors, lines, xs, { s = 1.1, sx = 0.95, height = 1.15, cowlColor = 0x0e0f11, cowlTint = TINT.none, bracket = DECK, setback = 0.6 } = {} ) {

	const ty = lines.sheerY( 0 ) - 0.14, kz = lines.zAft;
	const span = xs[ xs.length - 1 ] - xs[ 0 ] + 0.5;
	if ( bracket ) {

		add( 'body', roundedBox( span, 0.5, setback - 0.08, 0.06, 2 ).applyMatrix4( mat4( 0, ty - 0.22, kz - ( setback - 0.08 ) / 2 ) ), bracket );
		// a swim step on top, foam padded
		add( 'body', box( span - 0.1, 0.012, setback - 0.18 ).applyMatrix4( mat4( 0, ty + 0.034, kz - ( setback - 0.08 ) / 2 ) ), PAD( TINT.trim ) );

	}

	parts.drives = parts.drives || [];
	const legDrop = ( ty - 0.05 ) - lines.keelY( 0 ) + 0.12;
	for ( const x of xs ) {

		const ob = bigOutboard( s, sx, height, legDrop, { cowlColor, cowlTint } );
		parts.drives.push( { geo: ob.geo, prop: ob.prop, pivot: new Vector3( x, ty - 0.05, kz - setback ), maxTurn: 0.42 } );

	}

	const pz = kz - setback - 0.55 * s;
	anchors.roosters = xs.map( ( x ) => new Vector3( x, lines.keelY( 0 ) - 0.15, pz ) );
	anchors.nozzle = new Vector3( 0, lines.keelY( 0 ) - 0.15, pz );
	anchors.rooster = anchors.nozzle.clone();
	return ty;

}

// a recessed cockpit in a crowned deck: the cockpit runs from station c0 to c1, depth below the sheer;
// crownFore / crownAft: how much the deck crowns forward of / aft of the cockpit; gwIn: gunwale width
function cockpitDeck( add, lines, T, strips, { c0, c1, depth, crownFore = 0.12, crownAft = 0.04, gwIn = [ 0.02, 0.16 ], deckMat = DECK, sole = null } ) {

	const D = deckRows( lines, T, ( t ) => {

		const xs = lines.sheerX( t ), ys = lines.sheerY( t ), top = ys + 0.04;
		const gw = Math.max( 0.001, xs - mix( gwIn[ 0 ], gwIn[ 1 ], Math.min( 1, xs / 0.4 ) ) );
		const k = smooth( c0, c0 + 0.02, t ) * ( 1 - smooth( c1 - 0.02, c1, t ) );
		const crown = ( crownFore * smooth( c1, c1 + 0.1, t ) + crownAft * ( 1 - smooth( c0 - 0.04, c0, t ) ) ) * ( 1 - k );
		return deckProfile( xs, top, gw, top - depth * k, k, crown, 12 );

	} );
	add( 'body', stripGeometry( D.gunwale ), deckMat );
	for ( const g of stripGeometry( D.inner, { heal: true } ) ) {

		if ( ! sole ) {

			add( 'body', g, deckMat );
			continue;

		}

		// the sole gets its own finish, the liner up the sides the deck's
		const [ s, liner ] = splitTris( g, ( x, y, z ) => y < lines.sheerY( lines.tAtSheerZ( z ) ) + 0.04 - depth + 0.05 );
		add( 'body', s, sole );
		add( 'body', liner, deckMat );

	}

	closeTransom( add, strips, D, BOTTOM );
	return D;

}

// a curved top-edge frame for a windscreen (the same curve windscreen() draws)
function screenFrame( add, w, h, z0, y0, rake, wrap, mat = { color: BLACK, rough: 0.4 }, r = 0.016 ) {

	const fr = [];
	for ( let j = 0; j <= 28; j ++ ) {

		const u = j / 28 * 2 - 1;
		fr.push( [ u * w * 0.94, y0 + h, z0 - wrap * u * u - h * Math.tan( rake ) ] );

	}

	add( 'body', tube( fr, r, 6 ), mat );
	// the posts at the ends
	for ( const s of [ 1, - 1 ] ) add( 'body', tube( [ [ s * w, y0, z0 - wrap ], [ s * w * 0.94, y0 + h, z0 - wrap - h * Math.tan( rake ) ] ], r * 1.2, 6 ), mat );

}

// a dash: a carbon binnacle with two displays, the wheel and a throttle bank (n levers)
function dash( add, anchors, x, y, z, w, { wheelX = 0.38, levers = 2, screens = 2, wheelMat = { color: 0x151515, rough: 0.4 } } = {} ) {

	add( 'body', roundedBox( w, 0.3, 0.34, 0.06, 3 ).applyMatrix4( mat4( x, y, z, - 0.4 ) ), CARBON );
	const sw = Math.min( 0.42, ( w - 0.2 ) / screens - 0.04 );
	for ( let i = 0; i < screens; i ++ ) {

		const sx = x + ( i - ( screens - 1 ) / 2 ) * ( sw + 0.05 );
		add( 'body', box( sw, 0.004, sw * 0.6 ).applyMatrix4( mat4( sx, y + 0.155, z - 0.02, - 0.4 ) ), { color: 0x050505, rough: 0.1, pattern: PAT.lcd } );

	}

	add( 'body', steeringWheel( 0.18 ).map( ( g ) => g.applyMatrix4( mat4( wheelX, y + 0.02, z - 0.3, 0.45 ) ) ), wheelMat );
	anchors.wheel = new Vector3( wheelX, y + 0.02, z - 0.3 );
	const tx = wheelX > 0 ? wheelX - 0.42 : wheelX + 0.42;
	add( 'body', roundedBox( 0.06 + levers * 0.04, 0.12, 0.2, 0.03, 2 ).applyMatrix4( mat4( tx, y + 0.02, z - 0.32 ) ), ALU );
	for ( let i = 0; i < levers; i ++ ) {

		const lx = tx + ( i - ( levers - 1 ) / 2 ) * 0.035;
		add( 'body', tube( [ [ lx, y + 0.07, z - 0.34 ], [ lx, y + 0.25, z - 0.27 ] ], 0.01, 6, { capEnd: true } ), CHROME );

	}

}

// a supercharged / turbo V8 sitting on y (block base), centred at (x, z), crank along z
function v8( add, x, y, z, { block = { color: 0xb8361c, rough: 0.25, pattern: PAT.cowl }, blower = false, turbos = false, len = 0.8 } = {} ) {

	add( 'body', roundedBox( 0.58, 0.42, len, 0.05, 2 ).applyMatrix4( mat4( x, y + 0.21, z ) ), block );
	add( 'body', roundedBox( 0.5, 0.18, len * 0.9, 0.04, 2 ).applyMatrix4( mat4( x, y - 0.02, z ) ), { color: 0x16181b, rough: 0.5 } ); // sump
	// the two banks' rocker covers, 45 degrees out
	for ( const s of [ 1, - 1 ] ) add( 'body', roundedBox( 0.14, 0.09, len * 0.86, 0.035, 2 ).applyMatrix4( mat4( x + s * 0.24, y + 0.47, z, 0, 0, s * - 0.62 ) ), CHROME );
	// the timing cover and pulleys, the belt
	add( 'body', roundedBox( 0.42, 0.36, 0.08, 0.03, 2 ).applyMatrix4( mat4( x, y + 0.22, z + len / 2 + 0.04 ) ), ALU );
	for ( const [ px, py, r ] of [ [ 0, 0.12, 0.09 ], [ 0.16, 0.38, 0.05 ], [ - 0.16, 0.38, 0.05 ] ] ) add( 'body', cylinder( r, r, 0.05, 16 ).applyMatrix4( mat4( x + px, y + py, z + len / 2 + 0.1, Math.PI / 2 ) ), CHROME );
	if ( blower ) {

		// a roots blower on the intake, the belt up to it, a bug-catcher scoop with its butterflies
		add( 'body', roundedBox( 0.32, 0.24, len * 0.72, 0.05, 2 ).applyMatrix4( mat4( x, y + 0.6, z - 0.02 ) ), ALU );
		for ( let i = 0; i < 7; i ++ ) add( 'body', box( 0.33, 0.012, 0.012 ).applyMatrix4( mat4( x, y + 0.66, z - len * 0.32 + i * len * 0.1 ) ), ALU );
		add( 'body', box( 0.06, 0.5, 0.03 ).applyMatrix4( mat4( x, y + 0.4, z + len / 2 + 0.13 ) ), { color: 0x101010, rough: 0.7 } );
		add( 'body', cylinder( 0.08, 0.08, 0.06, 16 ).applyMatrix4( mat4( x, y + 0.62, z + len / 2 + 0.13, Math.PI / 2 ) ), CHROME );
		add( 'body', roundedBox( 0.3, 0.26, 0.36, 0.05, 3 ).applyMatrix4( mat4( x, y + 0.86, z + 0.04 ) ), ALU );
		add( 'body', box( 0.24, 0.18, 0.02 ).applyMatrix4( mat4( x, y + 0.88, z + 0.23 ) ), { color: 0x050505, rough: 0.9 } );
		for ( const s of [ 1, - 1 ] ) add( 'body', box( 0.004, 0.14, 0.12 ).applyMatrix4( mat4( x + s * 0.06, y + 0.88, z + 0.18, 0.5 ) ), CHROME );

	} else {

		add( 'body', roundedBox( 0.3, 0.16, len * 0.75, 0.04, 2 ).applyMatrix4( mat4( x, y + 0.56, z ) ), ALU );

	}

	if ( turbos ) {

		// twin turbos either side aft, the charge pipes forward to an intercooler, an oil-cooler canister
		for ( const s of [ 1, - 1 ] ) {

			const tx = x + s * 0.46, tz = z - len / 2 + 0.05;
			add( 'body', sphere( 0.11, 14, 10 ).applyMatrix4( mat4( tx, y + 0.42, tz, 0, 0, 0, 1, 1, 0.8 ) ), { color: 0x6d5a48, rough: 0.5, metal: 0.8 } );
			add( 'body', cylinder( 0.07, 0.07, 0.1, 14 ).applyMatrix4( mat4( tx, y + 0.42, tz - 0.12, Math.PI / 2 ) ), ALU );
			add( 'body', tube( [ [ tx, y + 0.42, tz + 0.08 ], [ tx, y + 0.65, tz + 0.25 ], [ x + s * 0.2, y + 0.82, z + 0.1 ], [ x, y + 0.85, z + len / 2 - 0.05 ] ], 0.045, 12 ), ALU );
			// the headers down into the turbo
			for ( let i = 0; i < 4; i ++ ) add( 'body', tube( [ [ x + s * 0.3, y + 0.3, z - len * 0.36 + i * len * 0.24 ], [ x + s * 0.4, y + 0.3, z - len * 0.36 + i * len * 0.24 ], [ tx, y + 0.36, tz + 0.04 ] ], 0.022, 8 ), { color: 0x8a8278, rough: 0.35, metal: 1 } );

		}

		add( 'body', cylinder( 0.1, 0.1, 0.32, 16 ).applyMatrix4( mat4( x + 0.12, y + 0.95, z + len / 2 - 0.05 ) ), ALU );
		add( 'body', roundedBox( 0.5, 0.14, 0.22, 0.04, 2 ).applyMatrix4( mat4( x, y + 0.82, z + len / 2 - 0.08 ) ), ALU );

	}

}

// eight chrome zoomie headers, four up each side of a V8 at (x, y, z), swept back and up
function zoomies( add, x, y, z, len = 0.8 ) {

	for ( const s of [ 1, - 1 ] ) for ( let i = 0; i < 4; i ++ ) {

		const zz = z - len * 0.36 + i * len * 0.24;
		add( 'body', tube( [ [ x + s * 0.3, y + 0.3, zz ], [ x + s * 0.44, y + 0.28, zz - 0.02 ], [ x + s * 0.5, y + 0.45, zz - 0.18 ], [ x + s * 0.54, y + 0.72, zz - 0.42 ] ], 0.036, 10, { capStart: true } ), CHROME );
		add( 'body', cylinder( 0.03, 0.03, 0.01, 10 ).applyMatrix4( mat4( x + s * 0.54, y + 0.725, zz - 0.42, - 0.9 ) ), { color: 0x050505, rough: 0.9 } );

	}

}

function radarDome( add, x, y, z ) {

	add( 'body', cylinder( 0.3, 0.32, 0.18, 24 ).applyMatrix4( mat4( x, y + 0.09, z ) ), { color: 0xf2f2f2, rough: 0.35 } );
	add( 'body', sphere( 0.3, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2 ).applyMatrix4( mat4( x, y + 0.18, z, 0, 0, 0, 1, 0.3, 1 ) ), { color: 0xf2f2f2, rough: 0.35 } );

}

function antenna( add, x, y, z, h = 1.8, lean = - 0.15 ) {

	add( 'body', cylinder( 0.008, 0.016, h, 6 ).applyMatrix4( mat4( x, y + h / 2 * Math.cos( lean ), z + h / 2 * Math.sin( lean ), lean ) ), { color: WHITE, rough: 0.4 } );
	add( 'body', cylinder( 0.03, 0.03, 0.08, 8 ).applyMatrix4( mat4( x, y + 0.04, z ) ), CHROME );

}

// ================================================================ six-outboard offshore V

function buildSixpack( def, lines ) {

	const { kit, add } = newKit();
	const glass = newKit();
	const { strips, T } = addHull( add, lines, { n: 100, rail: { out: 0.035, up: 0.04 }, railMat: { color: BLACK, rough: 0.6, pattern: PAT.rubber } } );
	const parts = {}, anchors = {};
	const c0 = 0.36, c1 = 0.6, depth = 0.66;
	cockpitDeck( add, lines, T, strips, { c0, c1, depth, crownFore: 0.16, crownAft: 0.05 } );

	// the cockpit: a non-skid sole, padded sides, the dash, two buckets and a bench of three behind
	const zA = lines.zAt( c0 + 0.025 ), zB = lines.zAt( c1 - 0.025 );
	const floorY = lines.sheerY( 0.48 ) + 0.04 - depth;
	const halfW = lines.sheerX( 0.48 ) - 0.2;
	add( 'body', box( halfW * 2, 0.012, zB - zA ).applyMatrix4( mat4( 0, floorY + 0.006, ( zA + zB ) / 2 ) ), { color: 0x2c2e31, rough: 0.85, pattern: PAT.nonskid } );
	for ( const s of [ 1, - 1 ] ) add( 'body', roundedBox( 0.08, depth * 0.7, zB - zA - 0.2, 0.03, 2 ).applyMatrix4( mat4( s * ( halfW + 0.02 ), floorY + depth * 0.45, ( zA + zB ) / 2 ) ), VINYL() );
	const dashZ = zB - 0.12;
	dash( add, anchors, 0, floorY + depth + 0.04, dashZ, halfW * 2, { wheelX: 0.42, levers: 6, screens: 3 } );
	const sz = dashZ - 1.0;
	bucketSeat( add, 0.42, floorY, sz, { w: 0.56 } );
	bucketSeat( add, - 0.42, floorY, sz, { w: 0.56 } );
	anchors.seat = new Vector3( 0.42, floorY + 0.49, sz + 0.02 );
	anchors.footY = floorY;
	anchors.helmEye = new Vector3( 0.42, floorY + 1.36, sz + 0.1 );
	// the rear bench, against the cockpit's aft bulkhead
	const bz = zA + 0.32;
	add( 'body', roundedBox( halfW * 2 - 0.1, 0.42, 0.5, 0.05, 2 ).applyMatrix4( mat4( 0, floorY + 0.21, bz ) ), DECK );
	add( 'body', roundedBox( halfW * 2 - 0.14, 0.13, 0.5, 0.05, 3 ).applyMatrix4( mat4( 0, floorY + 0.48, bz ) ), VINYL() );
	add( 'body', roundedBox( halfW * 2 - 0.14, 0.5, 0.13, 0.05, 3 ).applyMatrix4( mat4( 0, floorY + 0.78, bz - 0.24, - 0.18 ) ), VINYL() );
	// the wrap-round screen, tinted, sweeping back along the cockpit sides
	const wy = lines.sheerY( c1 ) + 0.05;
	glass.add( 'g', windscreen( halfW + 0.2, 0.46, zB + 0.25, wy, 1.0, 0.85, 32 ), {} );
	screenFrame( add, halfW + 0.2, 0.46, zB + 0.25, wy, 1.0, 0.85 );
	// the sun pad behind the cockpit, its roll bolster, and the engine deck's foam pads
	const pz = lines.zAt( c0 - 0.05 ), py = lines.sheerY( c0 - 0.05 ) + 0.09;
	add( 'body', roundedBox( halfW * 2 + 0.1, 0.14, 1.1, 0.06, 3 ).applyMatrix4( mat4( 0, py + 0.07, pz ) ), VINYL() );
	add( 'body', cylinder( 0.11, 0.11, halfW * 2 + 0.1, 18 ).applyMatrix4( mat4( 0, py + 0.16, pz + 0.55, 0, 0, Math.PI / 2 ) ), VINYL( TINT.accent ) );
	for ( const s of [ 1, - 1 ] ) {

		const z0 = lines.zAt( 0.08 ), z1 = lines.zAt( 0.26 );
		add( 'body', box( 0.8, 0.012, z1 - z0 ).applyMatrix4( mat4( s * 0.5, lines.sheerY( 0.17 ) + 0.095, ( z0 + z1 ) / 2 ) ), PAD( TINT.secondary ) );

	}

	// a scoop on the centreline of the engine deck
	add( 'body', roundedBox( 0.5, 0.12, 1.1, 0.05, 3 ).applyMatrix4( mat4( 0, lines.sheerY( 0.2 ) + 0.14, lines.zAt( 0.2 ) ) ), CARBON );
	add( 'body', box( 0.4, 0.07, 0.02 ).applyMatrix4( mat4( 0, lines.sheerY( 0.2 ) + 0.15, lines.zAt( 0.2 ) + 0.55 ) ), { color: 0x050505, rough: 0.8 } );

	for ( const s of [ 1, - 1 ] ) {

		cleat( add, s * ( lines.sheerX( 0.9 ) - 0.12 ), lines.sheerY( 0.9 ) + 0.06, lines.zAt( 0.9 ) );
		cleat( add, s * ( lines.sheerX( 0.05 ) - 0.15 ), lines.sheerY( 0.05 ) + 0.06, lines.zAt( 0.05 ) );
		grabRail( add, s * ( halfW + 0.12 ), lines.sheerY( 0.48 ) + 0.04, zA + 0.4, zB - 0.5 );

	}

	navLights( add, lines, { t: 0.82, inset: 0.12, lift: 0.06, sternT: 0.04 } );

	// six outboards, black, packed tight on the bracket
	outboardBank( add, parts, anchors, lines, [ - 1.2, - 0.72, - 0.24, 0.24, 0.72, 1.2 ], { s: 1.12, sx: 0.86, height: 1.15, cowlColor: 0x0e0f11 } );
	return finish( kit, glass, parts, anchors, lines, strips, def, { numT: 0.74, numH: 0.42, crew: [
		{ pose: 'drive', anchors: {} },
		{ pose: 'drive', anchors: { seat: new Vector3( - 0.42, floorY + 0.49, sz + 0.02 ), wheel: new Vector3( - 0.4, floorY + depth + 0.12, dashZ - 0.36 ) } },
	] } );

}

// ================================================================ super cat

function buildSupercat( def, lines ) {

	const { kit, add } = newKit();
	const glass = newKit();
	const parts = {}, anchors = {};
	const p = def.hull;
	const sw = p.B / 2 - p.tunnel, xc = p.tunnel + sw / 2;
	const sp = new CraftLines( { ...p, B: sw, tunnel: 0, pad: 0, transomFrac: 0.94, tMax: 0.5, bowPow: 1.35, bowRound: 1.0, chineFrac0: 0.72, chineFrac1: 0.5, strakes: 2 } );
	sp.solveFlotation( def.mass / 2 );
	let stripsAll = null;
	for ( const s of [ 1, - 1 ] ) stripsAll = addHull( add, sp, { n: 100, rail: null, xOff: s * xc } ).strips;

	// the deck: sponson sheer to sponson sheer over the tunnel, the bows split forward, the cockpit sunk
	// into it under the canopy
	const T = stations( 100 );
	const k0 = 0.4, k1 = 0.62, cw = 0.78; // cockpit stations, half-width
	const deck = [], roof = [];
	const floorOff = - 0.38;
	for ( const t of T ) {

		const z = sp.zAt( t );
		const xo = xc + sp.sheerX( t ), xi = xc - sp.sheerX( t );
		const ys = sp.sheerY( t ) + 0.02;
		const split = smooth( 0.84, 0.92, t );
		const crown = 0.2 * ( 1 - split ) * smooth( 0.0, 0.06, t );
		const k = smooth( k0, k0 + 0.015, t ) * ( 1 - smooth( k1 - 0.015, k1, t ) );
		const row = [];
		const N = 32;
		for ( let i = 0; i <= N; i ++ ) {

			const u = i / N;
			const x = mix( xo, 0, Math.pow( u, 0.85 ) );
			const overTunnel = smooth( xi + 0.05, xi - 0.1, x );
			let y = ys + crown * Math.sin( Math.min( 1, u * 1.2 ) * Math.PI / 2 );
			y = mix( y, sp.sheerY( t ) - 0.35, overTunnel * split );
			// the cockpit tub: a steep wall down to the floor inside cw
			y = mix( y, sp.sheerY( t ) + floorOff, k * smooth( cw + 0.06, cw - 0.02, x ) );
			row.push( [ Math.max( 0, x ), y, z ] );

		}

		row[ N ][ 0 ] = 0;
		deck.push( row );
		const ry = sp.sheerY( t ) - 0.42;
		roof.push( [ [ xi, ry, z ], [ xi * 0.5, ry + 0.05, z ], [ 0, ry + 0.07, z ] ] );

	}

	add( 'body', stripGeometry( deck, { heal: true } ), DECK );
	add( 'body', stripGeometry( roof ), { color: 0x16171a, rough: 0.5 } );
	const skirt = T.map( ( t ) => {

		const z = sp.zAt( t ), xi = xc - sp.sheerX( t ) * 0.98;
		return [ [ xi, sp.sheerY( t ), z ], [ xi, sp.sheerY( t ) - 0.34, z ] ];

	} );
	add( 'body', stripGeometry( skirt ), { color: WHITE, rough: 0.25, pattern: PAT.hull } );
	add( 'body', box( p.B - 0.1, 0.42, 0.04 ).applyMatrix4( mat4( 0, sp.sheerY( 0 ) - 0.17, sp.zAft + 0.02 ) ), BOTTOM );

	// in the tub: a floor, four low race seats in two rows, the dash
	const cz0 = sp.zAt( k0 ), cz1 = sp.zAt( k1 );
	const floorY = sp.sheerY( 0.5 ) + floorOff;
	add( 'body', box( cw * 2, 0.012, cz1 - cz0 ).applyMatrix4( mat4( 0, floorY + 0.006, ( cz0 + cz1 ) / 2 ) ), { color: 0x2c2e31, rough: 0.85, pattern: PAT.nonskid } );
	const s1 = mix( cz0, cz1, 0.62 ), s2 = mix( cz0, cz1, 0.28 );
	for ( const x of [ 0.36, - 0.36 ] ) {

		bucketSeat( add, x, floorY - 0.2, s1, { w: 0.5 } );
		bucketSeat( add, x, floorY - 0.2, s2, { w: 0.5 } );

	}

	dash( add, anchors, 0, floorY + 0.5, cz1 - 0.15, cw * 1.8, { wheelX: 0.36, levers: 2, screens: 3 } );
	anchors.seat = new Vector3( 0.36, floorY + 0.29, s1 + 0.02 );
	anchors.footY = floorY;
	anchors.helmEye = new Vector3( 0.36, floorY + 1.12, s1 + 0.12 );
	// the canopy: a low glass bubble over the tub, a carbon frame round its foot and two hoops
	const cy = sp.sheerY( 0.5 ) + 0.03;
	const canopyFn = ( u ) => {

		const k = Math.sin( Math.min( 1, u / 0.3 ) * Math.PI / 2 ) * ( 1 - 0.8 * smooth( 0.55, 1, u ) );
		return { z: mix( cz0 - 0.2, cz1 + 0.6, u ), cx: 0, cy, a: 0.25 + 0.68 * k, b: 0.04 + 0.7 * k, n: 2.6 };

	};

	const [ can ] = superLoft( canopyFn, { rows: 36, cols: 18, th0: 0, th1: Math.PI / 2 } );
	healCentreline( can );
	glass.add( 'g', [ can, mirrorX( can ) ], {} );
	const ring = [];
	for ( let i = 0; i <= 36; i ++ ) {

		const c = canopyFn( i / 36 );
		ring.push( [ c.a, cy + 0.01, c.z ] );

	}

	add( 'body', tube( ring, 0.03, 6 ), CARBON );
	add( 'body', tube( ring.map( ( [ x, y, z ] ) => [ - x, y, z ] ), 0.03, 6 ), CARBON );
	for ( const u of [ 0.34, 0.62 ] ) {

		const c = canopyFn( u ), pts = [];
		for ( let j = 0; j <= 16; j ++ ) {

			const th = Math.PI * j / 16;
			pts.push( [ Math.cos( th ) * c.a * 1.01, cy + Math.sin( th ) * c.b * 1.01, c.z ] );

		}

		add( 'body', tube( pts, 0.016, 6 ), CARBON );

	}

	// long engine hatches aft with NACA ducts, a centre spine between them
	for ( const s of [ 1, - 1 ] ) {

		const hz = sp.zAt( 0.2 ), hl = sp.zAt( 0.36 ) - sp.zAt( 0.04 );
		add( 'body', roundedBox( 0.62, 0.16, hl, 0.07, 3 ).applyMatrix4( mat4( s * 0.62, sp.sheerY( 0.2 ) + 0.27, hz ) ), { color: WHITE, rough: 0.25, pattern: PAT.cowl, anim: TINT.secondary } );
		for ( const f of [ 0.2, - 0.15 ] ) {

			add( 'body', extrudeProfile( [ [ 0.0, 0.0 ], [ 0.0, - 0.55 ], [ - 0.06, - 0.55 ], [ - 0.06, - 0.05 ] ], 0.24 ).map( ( g ) => g.translate( s * 0.62, sp.sheerY( 0.2 ) + 0.355, hz + f * hl + 0.3 ) ), { color: 0x08090a, rough: 0.8 } );

		}

	}

	add( 'body', roundedBox( 0.3, 0.1, sp.zAt( 0.38 ) - sp.zAt( 0.02 ), 0.04, 2 ).applyMatrix4( mat4( 0, sp.sheerY( 0.2 ) + 0.24, sp.zAt( 0.2 ) ) ), CARBON );

	for ( const s of [ 1, - 1 ] ) {

		cleat( add, s * xc, sp.sheerY( 0.9 ) + 0.03, sp.zAt( 0.9 ) );
		cleat( add, s * ( xc + 0.3 ), sp.sheerY( 0.05 ) + 0.03, sp.zAt( 0.05 ) );

	}

	navLights( add, sp, { t: 0.8, inset: 0, lift: 0.02, stern: false, xFn: ( t ) => xc + sp.sheerX( t ) - 0.06 } );

	// twin surface drives with big cleavers, and their rudders
	parts.drives = [];
	for ( const s of [ 1, - 1 ] ) {

		const { kit: dk, add: da } = newKit();
		da( 'p', roundedBox( 0.2, 0.2, 0.85, 0.06, 2 ).applyMatrix4( mat4( 0, 0, - 0.42 ) ), { color: 0x9ea3a8, rough: 0.25, metal: 1, pattern: PAT.alu } );
		da( 'p', box( 0.025, 0.55, 0.4 ).applyMatrix4( mat4( 0, - 0.25, - 1.15 ) ), { color: 0x9ea3a8, rough: 0.25, metal: 1, pattern: PAT.alu } );
		const prop = { geo: mergeParts( propeller( 0.3, 5, { cleaver: true, len: 0.14 } ), { color: 0xc8ccd0, rough: 0.12, metal: 1, pattern: PAT.chrome } ), pos: new Vector3( 0, 0, - 0.88 ) };
		parts.drives.push( { kit: dk, pivot: new Vector3( s * xc, sp.keelY( 0 ) + 0.22, sp.zAft - 0.02 ), maxTurn: 0.28, prop } );

	}

	anchors.nozzle = new Vector3( 0, sp.keelY( 0 ) + 0.1, sp.zAft - 0.9 );
	anchors.rooster = anchors.nozzle.clone();
	anchors.roosters = [ xc, - xc ].map( ( x ) => new Vector3( x, sp.keelY( 0 ) + 0.18, sp.zAft - 0.95 ) );
	anchors.bowSpray = sponsonSpray( sp, xc, 0 );
	const hull = hullOnlyGeo( stripsAll, [ xc, - xc ] );
	return finish( kit, glass, parts, anchors, sp, null, def, { hull, numT: 0.66, numH: 0.42, crew: [
		{ pose: 'drive', anchors: {} },
		{ pose: 'drive', anchors: { seat: new Vector3( - 0.36, floorY + 0.29, s1 + 0.02 ), wheel: new Vector3( - 0.36, floorY + 0.62, cz1 - 0.5 ) } },
	] } );

}

// ================================================================ hardtop centre console / T-top dayboat

function buildConsoleXL( def, lines ) {

	const hardtop = def.build === 'hardtop';
	const { kit, add } = newKit();
	const glass = newKit();
	const { strips, T } = addHull( add, lines, { n: 100, rail: { out: 0.04, up: 0.05 }, railMat: hardtop ? { color: 0x16181b, rough: 0.5, pattern: PAT.rubber } : { color: 0x2a2c2f, rough: 0.35, metal: 1, pattern: PAT.alu } } );
	const parts = {}, anchors = {};
	const depth = hardtop ? 0.8 : 0.66;
	cockpitDeck( add, lines, T, strips, { c0: 0.035, c1: 0.88, depth, crownFore: 0.05, crownAft: 0.0, gwIn: [ 0.03, 0.18 ], sole: PAD( TINT.trim ) } );
	const floorY = lines.sheerY( 0.45 ) + 0.04 - depth;

	// the console with its helm: a carbon dash, displays, the wheel, a throttle per engine
	const cz = lines.zAt( 0.52 ), cwid = hardtop ? 1.6 : 1.4;
	add( 'body', roundedBox( cwid, 1.15, 1.3, 0.14, 3 ).applyMatrix4( mat4( 0, floorY + 0.575, cz ) ), DECK );
	dash( add, anchors, 0, floorY + 1.18, cz - 0.42, cwid - 0.1, { wheelX: 0, levers: hardtop ? 5 : 2, screens: 2, wheelMat: CHROME } );
	// the screen: up to the top on the hardtop, a low wrap on the dayboat
	const sh = hardtop ? 0.82 : 0.42;
	glass.add( 'g', windscreen( cwid / 2 + 0.06, sh, cz + 0.62, floorY + 1.15, 0.42, 0.42, 26 ), {} );
	screenFrame( add, cwid / 2 + 0.06, sh, cz + 0.62, floorY + 1.15, 0.42, 0.42, hardtop ? { color: 0x16181b, rough: 0.4 } : CHROME, hardtop ? 0.03 : 0.014 );
	// a lounge in front of the console
	add( 'body', roundedBox( cwid - 0.1, 0.12, 0.62, 0.05, 3 ).applyMatrix4( mat4( 0, floorY + 0.5, cz + 0.98 ) ), VINYL() );
	add( 'body', roundedBox( cwid - 0.1, 0.44, 0.62, 0.06, 2 ).applyMatrix4( mat4( 0, floorY + 0.22, cz + 0.98 ) ), DECK );
	// the helm pod: three buckets on a moulded base with a cooler and cup holders behind
	const bz = cz - 1.35;
	add( 'body', roundedBox( 2.0, 0.42, 0.8, 0.08, 2 ).applyMatrix4( mat4( 0, floorY + 0.21, bz - 0.05 ) ), DECK );
	for ( const x of [ - 0.62, 0, 0.62 ] ) bucketSeat( add, x, floorY + 0.06, bz, { w: 0.56 } );
	add( 'body', roundedBox( 1.6, 0.55, 0.5, 0.06, 2 ).applyMatrix4( mat4( 0, floorY + 0.28, bz - 0.7 ) ), { color: 0x2a2c2f, rough: 0.4 } );
	for ( const x of [ - 0.4, - 0.2, 0.2, 0.4 ] ) add( 'body', cylinder( 0.045, 0.045, 0.02, 14, 1, true ).applyMatrix4( mat4( x, floorY + 0.56, bz - 0.7 ) ), CHROME );
	anchors.seat = new Vector3( 0, floorY + 0.55, bz + 0.02 );
	anchors.footY = floorY;
	anchors.helmEye = new Vector3( 0, floorY + 1.42, bz + 0.12 );
	// a bench across the transom, bow seating along the foredeck
	const tz = lines.zAt( 0.07 ), tw = lines.sheerX( 0.07 ) * 2 - 0.5;
	add( 'body', roundedBox( tw, 0.44, 0.55, 0.06, 2 ).applyMatrix4( mat4( 0, floorY + 0.22, tz ) ), DECK );
	add( 'body', roundedBox( tw, 0.13, 0.55, 0.05, 3 ).applyMatrix4( mat4( 0, floorY + 0.5, tz ) ), VINYL( TINT.secondary ) );
	add( 'body', roundedBox( tw, 0.42, 0.12, 0.05, 3 ).applyMatrix4( mat4( 0, floorY + 0.77, tz - 0.24, - 0.12 ) ), VINYL( TINT.secondary ) );
	for ( const s of [ 1, - 1 ] ) for ( const t of [ 0.7, 0.76, 0.82 ] ) {

		const z = lines.zAt( t ), x = lines.sheerX( t ) - 0.42;
		const fy = lines.sheerY( t ) + 0.04 - depth;
		add( 'body', roundedBox( 0.44, 0.44, 0.62, 0.05, 2 ).applyMatrix4( mat4( s * x, fy + 0.22, z ) ), DECK );
		add( 'body', roundedBox( 0.44, 0.12, 0.6, 0.05, 3 ).applyMatrix4( mat4( s * x, fy + 0.5, z ) ), VINYL( TINT.secondary ) );

	}

	// the top
	const ty0 = floorY + ( hardtop ? 2.08 : 2.25 ), tz0 = bz - 0.55, tz1 = cz + 0.75;
	const tl = tz1 - tz0;
	if ( hardtop ) {

		// four legs: two up from the screen's corners, two aft beside the pod
		for ( const s of [ 1, - 1 ] ) {

			add( 'body', tube( [ [ s * ( cwid / 2 + 0.04 ), floorY + 1.15, cz + 0.2 ], [ s * ( cwid / 2 + 0.02 ), ty0 - 0.06, cz + 0.05 ] ], 0.045, 10 ), { color: 0x16181b, rough: 0.35, metal: 0.6 } );
			add( 'body', tube( [ [ s * 1.0, floorY + 0.42, bz - 0.35 ], [ s * 0.98, ty0 - 0.06, tz0 + 0.25 ] ], 0.05, 10 ), { color: 0x16181b, rough: 0.35, metal: 0.6 } );

		}

		add( 'body', roundedBox( 2.5, 0.13, tl + 0.5, 0.06, 3 ).applyMatrix4( mat4( 0, ty0, ( tz0 + tz1 ) / 2 ) ), { color: WHITE, rough: 0.3, pattern: PAT.cowl, anim: TINT.primary } );
		add( 'body', roundedBox( 0.9, 0.02, tl + 0.42, 0.01, 1 ).applyMatrix4( mat4( 0, ty0 + 0.07, ( tz0 + tz1 ) / 2 ) ), { color: WHITE, rough: 0.3, pattern: PAT.cowl, anim: TINT.secondary } );
		radarDome( add, 0, ty0 + 0.07, ( tz0 + tz1 ) / 2 + 0.3 );
		for ( const s of [ 1, - 1 ] ) antenna( add, s * 1.05, ty0 + 0.06, tz0 + 0.05, 2.2, - 0.2 );
		// spreader lights and an LED strip under the edge
		for ( const s of [ 1, - 1 ] ) add( 'body', roundedBox( 0.18, 0.05, 0.08, 0.02, 2 ).applyMatrix4( mat4( s * 1.1, ty0 - 0.08, tz0 - 0.15 ) ), { color: 0xfff4dd, rough: 0.1, pattern: PAT.lamp } );
		add( 'body', box( 2.3, 0.012, 0.02 ).applyMatrix4( mat4( 0, ty0 - 0.07, tz0 - 0.2 ) ), { color: 0x4fb4ff, rough: 0.1, pattern: PAT.lamp } );

	} else {

		// a T-top on sculpted legs: two swept blades each side, a slim black top with a spreader
		for ( const s of [ 1, - 1 ] ) {

			add( 'body', tube( [ [ s * ( cwid / 2 - 0.1 ), floorY + 1.1, cz - 0.3 ], [ s * ( cwid / 2 + 0.05 ), floorY + 1.7, cz - 0.55 ], [ s * 0.95, ty0 - 0.06, cz - 0.95 ] ], 0.06, 10 ), CARBON );
			add( 'body', tube( [ [ s * ( cwid / 2 - 0.1 ), floorY + 1.1, cz + 0.3 ], [ s * ( cwid / 2 + 0.05 ), floorY + 1.8, cz + 0.2 ], [ s * 0.95, ty0 - 0.06, cz + 0.1 ] ], 0.05, 10 ), CARBON );

		}

		add( 'body', roundedBox( 2.2, 0.08, tl * 0.8, 0.035, 3 ).applyMatrix4( mat4( 0, ty0, cz - 0.6 ) ), { color: 0x16181b, rough: 0.35, pattern: PAT.cowl } );
		// the open frame aft, rocket launchers along it
		add( 'body', tube( [ [ 1.0, ty0, cz - 0.6 - tl * 0.4 ], [ 0.95, ty0 + 0.12, cz - 0.6 - tl * 0.48 ], [ - 0.95, ty0 + 0.12, cz - 0.6 - tl * 0.48 ], [ - 1.0, ty0, cz - 0.6 - tl * 0.4 ] ], 0.035, 8 ), CARBON );
		for ( let i = 0; i < 4; i ++ ) add( 'body', cylinder( 0.025, 0.025, 0.26, 8, 1, true ).applyMatrix4( mat4( - 0.6 + i * 0.4, ty0 + 0.24, cz - 0.6 - tl * 0.48, - 0.35 ) ), CHROME );
		antenna( add, 0.8, ty0 + 0.04, cz - 0.6 - tl * 0.35, 1.6, - 0.25 );
		radarDome( add, 0, ty0 + 0.04, cz - 0.6 );

	}

	for ( const s of [ 1, - 1 ] ) {

		cleat( add, s * ( lines.sheerX( 0.9 ) - 0.16 ), lines.sheerY( 0.9 ) + 0.06, lines.zAt( 0.9 ) );
		cleat( add, s * ( lines.sheerX( 0.05 ) - 0.18 ), lines.sheerY( 0.05 ) + 0.06, lines.zAt( 0.05 ) );
		grabRail( add, s * ( lines.sheerX( 0.5 ) - 0.14 ), lines.sheerY( 0.5 ) + 0.05, cz - 0.8, cz + 0.8 );

	}

	if ( hardtop ) {

		add( 'body', tube( [ [ 0.4, lines.sheerY( 0.9 ) + 0.06, lines.zAt( 0.85 ) ], [ 0.34, lines.sheerY( 0.95 ) + 0.55, lines.zAt( 0.94 ) ], [ 0, lines.sheerY( 0.99 ) + 0.6, lines.zBow - 0.2 ], [ - 0.34, lines.sheerY( 0.95 ) + 0.55, lines.zAt( 0.94 ) ], [ - 0.4, lines.sheerY( 0.9 ) + 0.06, lines.zAt( 0.85 ) ] ], 0.02, 8 ), CHROME );
		// underwater lights in the transom, either side of the drives (they light the wash at night)
		const uy = lines.keelY( 0 ) + 0.22;
		for ( const x of [ - 1.35, - 1.05, 1.05, 1.35 ] ) add( 'body', cylinder( 0.06, 0.06, 0.02, 14 ).applyMatrix4( mat4( x, uy + Math.abs( x ) * 0.25, lines.zAft - 0.005, Math.PI / 2 ) ), { color: 0xff3a8a, rough: 0.1, pattern: PAT.lamp } );

	}

	navLights( add, lines, { t: 0.84, inset: 0.12, lift: 0.06, stern: false } );
	const xs = hardtop ? [ - 1.36, - 0.68, 0, 0.68, 1.36 ] : [ - 0.4, 0.4 ];
	outboardBank( add, parts, anchors, lines, xs, hardtop
		? { s: 1.16, sx: 0.98, height: 1.2, cowlColor: WHITE, cowlTint: TINT.secondary, setback: 0.7 }
		: { s: 1.2, sx: 1.0, height: 1.2, cowlColor: 0x8a8e93, cowlTint: TINT.none, setback: 0.7 } );
	return finish( kit, glass, parts, anchors, lines, strips, def, { numT: 0.66, numH: hardtop ? 0.48 : 0.0, crew: [ { pose: 'drive', anchors: {} } ] } );

}

// ================================================================ blown flat-bottom drag boat

function buildFlatty( def, lines ) {

	const { kit, add } = newKit();
	const glass = newKit();
	const { strips, T } = addHull( add, lines, { n: 80, rail: { out: 0.025, up: 0.03 } } );
	const parts = {}, anchors = {};
	const c0 = 0.36, c1 = 0.64, depth = 0.42;
	const deckMat = { color: WHITE, rough: 0.22, pattern: PAT.cowl, anim: TINT.secondary };
	cockpitDeck( add, lines, T, strips, { c0, c1, depth, crownFore: 0.1, crownAft: 0.0, gwIn: [ 0.02, 0.1 ], deckMat } );
	const floorY = lines.sheerY( 0.5 ) + 0.04 - depth;
	const zA = lines.zAt( c0 + 0.02 ), zB = lines.zAt( c1 - 0.02 );
	const halfW = lines.sheerX( 0.5 ) - 0.12;
	add( 'body', box( halfW * 2, 0.01, zB - zA ).applyMatrix4( mat4( 0, floorY + 0.005, ( zA + zB ) / 2 ) ), { color: 0x16181b, rough: 0.9, pattern: PAT.fabric } );
	// the tuck-and-roll bench, full width
	const bz = mix( zA, zB, 0.3 );
	add( 'body', roundedBox( halfW * 2 - 0.05, 0.16, 0.55, 0.06, 3 ).applyMatrix4( mat4( 0, floorY + 0.24, bz ) ), VINYL( TINT.secondary ) );
	add( 'body', roundedBox( halfW * 2 - 0.05, 0.42, 0.14, 0.06, 3 ).applyMatrix4( mat4( 0, floorY + 0.5, bz - 0.28, - 0.2 ) ), VINYL( TINT.secondary ) );
	add( 'body', box( halfW * 2 - 0.1, 0.16, 0.5 ).applyMatrix4( mat4( 0, floorY + 0.08, bz ) ), { color: 0x16181b, rough: 0.7 } );
	// a small dash with gauges, a chrome wheel, the hand throttle
	const dz = zB - 0.08, dy = lines.sheerY( c1 ) + 0.02;
	add( 'body', roundedBox( halfW * 1.6, 0.16, 0.12, 0.04, 2 ).applyMatrix4( mat4( 0, dy - 0.1, dz, - 0.3 ) ), { color: WHITE, rough: 0.25, pattern: PAT.cowl, anim: TINT.primary } );
	for ( let i = 0; i < 4; i ++ ) {

		const gx = 0.48 - i * 0.2;
		add( 'body', cylinder( 0.045, 0.045, 0.03, 16 ).applyMatrix4( mat4( gx, dy - 0.08, dz - 0.07, Math.PI / 2 - 0.3 ) ), CHROME );
		add( 'body', cylinder( 0.036, 0.036, 0.032, 16 ).applyMatrix4( mat4( gx, dy - 0.08, dz - 0.072, Math.PI / 2 - 0.3 ) ), { color: 0x0a0a0a, rough: 0.2 } );

	}

	add( 'body', steeringWheel( 0.17 ).map( ( g ) => g.applyMatrix4( mat4( 0.42, dy - 0.04, dz - 0.32, 0.5 ) ) ), CHROME );
	anchors.wheel = new Vector3( 0.42, dy - 0.04, dz - 0.32 );
	anchors.seat = new Vector3( 0.42, floorY + 0.32, bz + 0.02 );
	anchors.footY = floorY;
	anchors.helmEye = new Vector3( 0.42, floorY + 1.16, bz + 0.12 );
	// the motor: out in the open aft of the cockpit, its blower and scoop up in the wind
	const ez = lines.zAt( 0.22 ), ey = lines.sheerY( 0.22 ) - 0.06;
	v8( add, 0, ey, ez, { blower: true, len: 0.82 } );
	zoomies( add, 0, ey, ez, 0.82 );
	// an engine well rim and a low windscreen
	add( 'body', tube( [ [ 0.5, lines.sheerY( 0.1 ) + 0.05, lines.zAt( 0.1 ) ], [ 0.52, lines.sheerY( 0.22 ) + 0.05, ez ], [ 0.5, lines.sheerY( 0.33 ) + 0.05, lines.zAt( 0.33 ) ], [ - 0.5, lines.sheerY( 0.33 ) + 0.05, lines.zAt( 0.33 ) ], [ - 0.52, lines.sheerY( 0.22 ) + 0.05, ez ], [ - 0.5, lines.sheerY( 0.1 ) + 0.05, lines.zAt( 0.1 ) ] ], 0.02, 8 ), CHROME );
	glass.add( 'g', windscreen( halfW * 0.9, 0.16, zB + 0.12, lines.sheerY( c1 ) + 0.05, 0.9, 0.3, 20 ), {} );
	screenFrame( add, halfW * 0.9, 0.16, zB + 0.12, lines.sheerY( c1 ) + 0.05, 0.9, 0.3, CHROME, 0.012 );
	// a bow eye and tow ring, stern cleats
	add( 'body', tube( [ [ 0, lines.sheerY( 0.98 ) - 0.15, lines.zBow - 0.04 ], [ 0, lines.sheerY( 0.98 ) - 0.08, lines.zBow + 0.04 ], [ 0, lines.sheerY( 0.98 ) - 0.01, lines.zBow - 0.04 ] ], 0.012, 6 ), CHROME );
	for ( const s of [ 1, - 1 ] ) cleat( add, s * ( lines.sheerX( 0.04 ) - 0.1 ), lines.sheerY( 0.04 ) + 0.04, lines.zAt( 0.04 ) );

	// the drive: a shaft strut and a surface-piercing cleaver behind the transom, the rudder behind it
	const ky = lines.keelY( 0 ), kz = lines.zAft;
	const { kit: sk, add: sa } = newKit();
	sa( 'p', roundedBox( 0.06, 0.24, 0.3, 0.02, 2 ).applyMatrix4( mat4( 0, 0.1, 0.12 ) ), CHROME );
	sa( 'p', cylinder( 0.03, 0.03, 0.5, 10 ).applyMatrix4( mat4( 0, 0, 0.2, Math.PI / 2 ) ), CHROME );
	const prop = { geo: mergeParts( propeller( 0.2, 4, { cleaver: true } ), { color: 0xd8b060, rough: 0.15, metal: 1, pattern: PAT.chrome } ), pos: new Vector3( 0, 0, - 0.08 ) };
	const { kit: rk, add: ra } = newKit();
	ra( 'p', extrudeProfile( [ [ 0.05, 0.08 ], [ 0.05, - 0.24 ], [ - 0.36, - 0.26 ], [ - 0.34, 0.06 ] ], 0.022 ), CHROME );
	ra( 'p', cylinder( 0.02, 0.02, 0.4, 8 ).applyMatrix4( mat4( 0, 0.2, 0 ) ), CHROME );
	parts.drives = [
		{ kit: sk, pivot: new Vector3( 0, ky - 0.04, kz - 0.25 ), maxTurn: 0, prop },
		{ kit: rk, pivot: new Vector3( 0, ky + 0.05, kz - 0.45 ), maxTurn: 0.5 },
	];
	anchors.nozzle = new Vector3( 0, ky - 0.05, kz - 0.35 );
	anchors.rooster = anchors.nozzle.clone().add( new Vector3( 0, 0.05, - 0.2 ) );
	return finish( kit, glass, parts, anchors, lines, strips, def, { numT: 0.8, numH: 0.2, crew: [ { pose: 'drive', anchors: {} } ] } );

}

// ================================================================ jet sprint boat

function buildSprint( def, lines ) {

	const { kit, add } = newKit();
	const glass = newKit();
	const hullMat = { color: WHITE, rough: 0.25, pattern: PAT.hull };
	const { strips, T } = addHull( add, lines, { n: 70, rail: { out: 0.02, up: 0.03 }, railMat: ALU, topMat: hullMat } );
	const parts = {}, anchors = {};
	const depth = 0.5;
	// a narrow welded gunwale round a cockpit that is nearly the whole boat
	cockpitDeck( add, lines, T, strips, { c0: 0.05, c1: 0.86, depth, crownFore: 0.08, crownAft: 0.0, gwIn: [ 0.02, 0.07 ], deckMat: { color: WHITE, rough: 0.25, pattern: PAT.deck }, sole: { color: 0xc0c4c8, rough: 0.35, metal: 1, pattern: PAT.alu } } );
	const floorY = lines.sheerY( 0.5 ) + 0.04 - depth;
	// two race buckets forward, the driver's wheel, the navigator's grab handle
	const sz = lines.zAt( 0.64 );
	for ( const x of [ 0.4, - 0.4 ] ) {

		add( 'body', roundedBox( 0.5, 0.1, 0.46, 0.04, 2 ).applyMatrix4( mat4( x, floorY + 0.32, sz ) ), CARBON );
		add( 'body', roundedBox( 0.52, 0.7, 0.1, 0.05, 2 ).applyMatrix4( mat4( x, floorY + 0.68, sz - 0.24, - 0.12 ) ), CARBON );
		for ( const s of [ 1, - 1 ] ) add( 'body', roundedBox( 0.06, 0.32, 0.4, 0.03, 2 ).applyMatrix4( mat4( x + s * 0.26, floorY + 0.5, sz - 0.04 ) ), CARBON );
		add( 'body', roundedBox( 0.42, 0.06, 0.4, 0.03, 2 ).applyMatrix4( mat4( x, floorY + 0.38, sz ) ), VINYL( TINT.accent ) );
		add( 'body', box( 0.3, 0.3, 0.3 ).applyMatrix4( mat4( x, floorY + 0.15, sz ) ), { color: 0x2a2c2f, rough: 0.5 } );
		// harness straps
		for ( const s of [ 1, - 1 ] ) add( 'body', box( 0.05, 0.6, 0.01 ).applyMatrix4( mat4( x + s * 0.1, floorY + 0.7, sz - 0.19, - 0.12 ) ), { color: 0xd71920, rough: 0.7, pattern: PAT.fabric } );

	}

	const dz = lines.zAt( 0.8 ), dy = floorY + 0.55;
	add( 'body', roundedBox( 1.3, 0.24, 0.3, 0.04, 2 ).applyMatrix4( mat4( 0, dy, dz, - 0.4 ) ), CARBON );
	add( 'body', box( 0.24, 0.004, 0.14 ).applyMatrix4( mat4( 0.4, dy + 0.125, dz - 0.02, - 0.4 ) ), { color: 0x050505, rough: 0.1, pattern: PAT.lcd } );
	add( 'body', steeringWheel( 0.16 ).map( ( g ) => g.applyMatrix4( mat4( 0.4, dy + 0.02, dz - 0.36, 0.55 ) ) ), { color: 0x151515, rough: 0.4 } );
	anchors.wheel = new Vector3( 0.4, dy + 0.02, dz - 0.36 );
	add( 'body', tube( [ [ - 0.55, dy + 0.05, dz - 0.2 ], [ - 0.5, dy + 0.15, dz - 0.32 ], [ - 0.3, dy + 0.15, dz - 0.32 ], [ - 0.25, dy + 0.05, dz - 0.2 ] ], 0.016, 8 ), GOLD );
	anchors.seat = new Vector3( 0.4, floorY + 0.41, sz + 0.02 );
	anchors.footY = floorY;
	anchors.helmEye = new Vector3( 0.4, floorY + 1.28, sz + 0.1 );

	// the motor amidships-aft, a twin-turbo V8 in bare aluminium
	const ez = lines.zAt( 0.3 );
	v8( add, 0, floorY + 0.12, ez, { block: { color: 0xb8bcc0, rough: 0.3, metal: 1, pattern: PAT.alu }, turbos: true, len: 0.78 } );
	add( 'body', roundedBox( 0.5, 0.35, 0.3, 0.04, 2 ).applyMatrix4( mat4( 0, floorY + 0.3, lines.zAt( 0.12 ) ) ), { color: 0x2a2c2f, rough: 0.4 } ); // the jet unit's housing

	// the roll cage: a hoop over the seats, a lower one aft, rails between them and down to the bow, stays
	// to the transom corners, a diagonal
	const R = 0.032;
	const hz1 = sz - 0.36, hy1 = floorY + 1.45, hz2 = lines.zAt( 0.2 ), hy2 = floorY + 1.2;
	const hoop = ( z, y, w, base ) => tube( [ [ w + 0.06, base, z ], [ w, y - 0.15, z ], [ w * 0.7, y, z ], [ - w * 0.7, y, z ], [ - w, y - 0.15, z ], [ - w - 0.06, base, z ] ], R, 10 );
	const xw = lines.sheerX( 0.5 ) - 0.16;
	add( 'body', hoop( hz1, hy1, xw - 0.05, floorY + 0.02 ), GOLD );
	add( 'body', hoop( hz2, hy2, xw - 0.1, floorY + 0.02 ), GOLD );
	for ( const s of [ 1, - 1 ] ) {

		const xa = s * ( xw - 0.05 ) * 0.7, xb = s * ( xw - 0.1 ) * 0.7;
		add( 'body', tube( [ [ xb, hy2, hz2 ], [ xa, hy1, hz1 ], [ s * 0.45, lines.sheerY( 0.84 ) + 0.42, lines.zAt( 0.8 ) ], [ s * 0.4, lines.sheerY( 0.9 ) + 0.06, lines.zAt( 0.9 ) ] ], R, 10 ), GOLD );
		add( 'body', tube( [ [ xb, hy2, hz2 ], [ s * ( lines.sheerX( 0.03 ) - 0.12 ), lines.sheerY( 0.03 ) + 0.05, lines.zAt( 0.03 ) ] ], R * 0.9, 10 ), GOLD );

	}

	add( 'body', tube( [ [ ( xw - 0.05 ) * 0.7, hy1, hz1 ], [ - ( xw - 0.1 ) * 0.7, hy2, hz2 ] ], R * 0.85, 10 ), GOLD );
	// a race number board on the cage
	add( 'body', roundedBox( 0.36, 0.2, 0.012, 0.02, 2 ).applyMatrix4( mat4( 0.42, hy1 + 0.02, hz1 - 0.035 ) ), { color: 0x101010, rough: 0.5 } );

	// the jet: its steering nozzle and the reverse bucket (raised) swing with the wheel
	const ky = lines.keelY( 0 );
	const { kit: nk, add: na } = newKit();
	na( 'p', cylinder( 0.09, 0.12, 0.34, 18, 1, true ).applyMatrix4( mat4( 0, 0, - 0.17, Math.PI / 2 ) ), { color: 0x9ea3a8, rough: 0.25, metal: 1, pattern: PAT.alu } );
	na( 'p', extrudeProfile( [ [ 0.46, - 0.26 ], [ 0.46, - 0.34 ], [ 0.12, - 0.42 ], [ 0.12, - 0.34 ] ], 0.46 ), { color: 0x101010, rough: 0.5 } );
	for ( const s of [ 1, - 1 ] ) na( 'p', box( 0.02, 0.36, 0.08 ).applyMatrix4( mat4( s * 0.2, 0.15, - 0.15 ) ), { color: 0x9ea3a8, rough: 0.25, metal: 1, pattern: PAT.alu } );
	parts.nozzle = { kit: nk, pivot: new Vector3( 0, ky + 0.16, lines.zAft - 0.02 ), maxTurn: 0.45 };
	anchors.nozzle = new Vector3( 0, ky + 0.14, lines.zAft - 0.38 );
	anchors.rooster = anchors.nozzle.clone().add( new Vector3( 0, 0.05, - 0.1 ) );
	return finish( kit, glass, parts, anchors, lines, strips, def, { numT: 0.42, numH: 0.26, crew: [
		{ pose: 'drive', anchors: {} },
		{ pose: 'drive', anchors: { seat: new Vector3( - 0.4, floorY + 0.41, sz + 0.02 ), wheel: new Vector3( - 0.4, dy + 0.12, dz - 0.32 ) } },
	] } );

}

export const SUPER_BUILDS = { sixpack: buildSixpack, supercat: buildSupercat, hardtop: buildConsoleXL, dayboat: buildConsoleXL, flatty: buildFlatty, sprint: buildSprint };

// shared with HyperBoats.js
export { v8, zoomies, bucketSeat, dash, CHROME, ALU, CARBON, DECK, BOTTOM, VINYL };
