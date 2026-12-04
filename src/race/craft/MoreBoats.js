import { Vector3 } from '../../engine/index.js';
import { box, roundedBox, cylinder, sphere, mat4 } from '../../world/boat/GeoKit.js';
import { superLoft, superPoint, tube, mirrorX, healCentreline, extrudeProfile } from './Loft.js';
import { stripGeometry, transomCap, stations } from './HullMesh.js';
import { CraftLines } from './CraftLines.js';
import { PAT, TINT } from './CraftMaterial.js';
import { navLights } from './Fittings.js';
import {
	newKit, deckRows, deckProfile, steeringWheel, windscreen, bucketSeat, bolster, propeller, outboard, mergeParts,
	addHull, hullOnlyGeo, cleat, exhausts, grabRail, wing, sponsonSpray, finish, smooth, mix, BLACK, WHITE,
} from './RaceBoats.js';

// Four more race boats on CraftLines (v1.6), and the deck hardware every procedural boat now carries:
//   rib       a rigid inflatable: deep-V GRP hull under a PVC collar, a centre console with jockey seats,
//             a radar arch, dry boxes lashed forward, twin outboards
//   console   a centre-console sport fisher: deep cockpit, console with a wrap screen, a T-top on alloy
//             legs with rod holders, a leaning post, triple outboards on a bracket
//   tunnel    a Formula 1 tunnel boat: two slim sponsons and the tunnel, the carbon safety cell under a
//             canopy, a tall race outboard
//   runabout  a mahogany sport runabout after the renderings it was drawn from: dark figured mahogany
//             topsides under deep varnish, a planked foredeck with pale caulking, a wrap-round screen
//             with a chrome frame, red and cream leather, the raised engine-deck spine, chrome cleats,
//             grab handles and exhausts, a teak swim platform, a shaft drive and rudder

const CHROME = { color: 0xd0d4d8, rough: 0.1, metal: 1, pattern: PAT.chrome };
const ALU = { color: 0xb8bcc0, rough: 0.28, metal: 1, pattern: PAT.alu };

// a lashed dry box / parcel crate (the delivery side jobs' cargo look)
function crate( add, x, y, z, w = 0.5, h = 0.36, d = 0.42, yaw = 0, color = 0xd9a441 ) {

	add( 'body', roundedBox( w, h, d, 0.03, 2 ).applyMatrix4( mat4( x, y + h / 2, z, 0, yaw, 0 ) ), { color, rough: 0.55 } );
	add( 'body', box( w + 0.01, 0.025, 0.05 ).applyMatrix4( mat4( x, y + h - 0.03, z, 0, yaw, 0 ) ), { color: 0x16181b, rough: 0.7, pattern: PAT.fabric } );
	add( 'body', box( 0.05, h + 0.01, d + 0.01 ).applyMatrix4( mat4( x, y + h / 2, z, 0, yaw, 0 ) ), { color: 0x16181b, rough: 0.7, pattern: PAT.fabric } );

}

function closeTransom( add, strips, D, mat ) {

	const ring = [ ...strips.bottom[ 0 ], ...strips.lip[ 0 ].slice( 1 ), ...strips.topsides[ 0 ].slice( 1 ), ...( strips.rail && strips.rail.length ? strips.rail[ 0 ].slice( 1 ) : [] ), ...D.gunwale[ 0 ].slice( 1 ), ...D.inner[ 0 ].slice( 1 ) ];
	add( 'body', transomCap( ring ), mat );

}

// split a geometry's triangles by a test on their centroid (x, y, z)
function splitTris( g, test ) {

	const pos = g.attributes.position.array, idx = g.index.array, a = [], b = [];
	for ( let t = 0; t < idx.length; t += 3 ) {

		let x = 0, y = 0, z = 0;
		for ( let k = 0; k < 3; k ++ ) {

			x += pos[ idx[ t + k ] * 3 ];
			y += pos[ idx[ t + k ] * 3 + 1 ];
			z += pos[ idx[ t + k ] * 3 + 2 ];

		}

		( test( x / 3, y / 3, z / 3 ) ? a : b ).push( idx[ t ], idx[ t + 1 ], idx[ t + 2 ] );

	}

	const ga = g.clone(), gb = g.clone();
	ga.setIndex( a );
	gb.setIndex( b );
	return [ ga, gb ];

}

// ================================================================ RIB

function buildRib( def, lines ) {

	const { kit, add } = newKit();
	const glass = newKit();
	const { strips, T } = addHull( add, lines, { n: 90, rail: null } );
	const parts = {}, anchors = {};
	const depth = 0.32;
	// a self-draining sole just under the sheer, inside the collar
	const D = deckRows( lines, T, ( t ) => {

		const xs = lines.sheerX( t ), ys = lines.sheerY( t );
		const gw = Math.max( 0.001, xs - 0.04 );
		const k = smooth( 0.02, 0.05, t ) * ( 1 - smooth( 0.86, 0.9, t ) );
		return deckProfile( xs, ys, gw, ys - depth * k, k, 0.06 * ( 1 - k ) );

	} );
	add( 'body', stripGeometry( D.gunwale ), { color: WHITE, rough: 0.3, pattern: PAT.deck } );
	add( 'body', stripGeometry( D.inner, { heal: true } ), { color: 0x3b3f44, rough: 0.85, pattern: PAT.nonskid } );
	closeTransom( add, strips, D, { color: WHITE, rough: 0.3, pattern: PAT.bottom } );

	// the collar: one tube from the port quarter round the bow to the starboard quarter, coned aft
	const R = 0.27;
	const side = ( s, rev ) => {

		const pts = [];
		for ( let i = 0; i <= 40; i ++ ) {

			const t = i / 40 * 0.985;
			const x = s * ( lines.sheerX( t ) + R * 0.5 * ( 1 - smooth( 0.9, 0.985, t ) ) );
			pts.push( [ x, lines.sheerY( t ) + R * 0.35, lines.zAt( t ) ] );

		}

		return rev ? pts.reverse() : pts;

	};

	const aft = ( s ) => [ s * ( lines.sheerX( 0 ) + R * 0.45 ), lines.sheerY( 0 ) + R * 0.45, lines.zAft - 0.45 ];
	const path = [ aft( 1 ), ...side( 1, false ), [ 0, lines.sheerY( 1 ) + R * 0.3, lines.zBow - 0.02 ], ...side( - 1, true ), aft( - 1 ) ];
	const n = path.length;
	const rFn = ( u ) => R * ( 0.55 + 0.45 * smooth( 0, 0.03, u ) * smooth( 0, 0.03, 1 - u ) );
	add( 'body', tube( path, rFn, 18, { capStart: true, capEnd: true } ), { color: WHITE, rough: 0.35, pattern: PAT.inflatable, anim: TINT.trim } );
	// a rubbing strake along the collar and a coloured band on top
	const offset = ( dy, out ) => path.slice( 2, n - 2 ).map( ( p ) => [ p[ 0 ] + Math.sign( p[ 0 ] || 1 ) * out, p[ 1 ] + dy, p[ 2 ] ] );
	add( 'body', tube( offset( - R * 0.25, R * 0.9 ), 0.035, 8 ), { color: BLACK, rough: 0.7, pattern: PAT.rubber } );
	add( 'body', tube( offset( R * 0.55, R * 0.55 ), 0.02, 6 ), { color: WHITE, rough: 0.35, pattern: PAT.inflatable, anim: TINT.secondary } );
	// grab lines along the collar
	for ( const s of [ 1, - 1 ] ) for ( let i = 0; i < 5; i ++ ) {

		const t = 0.15 + i * 0.14;
		add( 'body', box( 0.03, 0.04, 0.05 ).applyMatrix4( mat4( s * ( lines.sheerX( t ) + R * 0.5 ), lines.sheerY( t ) + R * 1.3, lines.zAt( t ) ) ), { color: BLACK, rough: 0.7, pattern: PAT.rubber } );

	}

	// the console with jockey seats, and the screen
	const floorY = lines.sheerY( 0.45 ) - depth;
	const cz = lines.zAt( 0.5 );
	add( 'body', roundedBox( 0.95, 0.95, 0.8, 0.1, 3 ).applyMatrix4( mat4( 0, floorY + 0.475, cz ) ), { color: WHITE, rough: 0.25, pattern: PAT.deck } );
	add( 'body', roundedBox( 0.85, 0.06, 0.4, 0.02, 2 ).applyMatrix4( mat4( 0, floorY + 0.98, cz - 0.18, - 0.45 ) ), { color: 0x101112, rough: 0.3, pattern: PAT.carbon } );
	add( 'body', box( 0.42, 0.005, 0.22 ).applyMatrix4( mat4( 0.15, floorY + 1.01, cz - 0.16, - 0.45 ) ), { color: 0x050505, rough: 0.1, pattern: PAT.lcd } );
	add( 'body', steeringWheel( 0.18 ).map( ( g ) => g.applyMatrix4( mat4( - 0.2, floorY + 0.98, cz - 0.42, 0.4 ) ) ), { color: 0x151515, rough: 0.4 } );
	anchors.wheel = new Vector3( - 0.2, floorY + 0.98, cz - 0.42 );
	glass.add( 'g', windscreen( 0.52, 0.42, cz + 0.36, floorY + 0.95, 0.55, 0.22, 16 ), {} );
	add( 'body', tube( [ [ - 0.5, floorY + 1.2, cz + 0.12 ], [ - 0.5, floorY + 1.45, cz + 0.05 ], [ 0.5, floorY + 1.45, cz + 0.05 ], [ 0.5, floorY + 1.2, cz + 0.12 ] ], 0.018, 8 ), CHROME );
	const bz = cz - 0.95;
	bolster( add, - 0.3, floorY, bz );
	bolster( add, 0.3, floorY, bz );
	anchors.seat = new Vector3( - 0.3, floorY + 0.78, bz + 0.02 );
	anchors.footY = floorY;
	anchors.helmEye = new Vector3( - 0.3, floorY + 1.62, bz + 0.1 );
	// the radar arch aft: two alloy legs, a crossbar, the radome and a whip aerial
	const az = lines.zAt( 0.16 ), aw = lines.sheerX( 0.16 ) - 0.12, ay = lines.sheerY( 0.16 );
	for ( const s of [ 1, - 1 ] ) add( 'body', tube( [ [ s * aw, ay, az ], [ s * aw * 0.92, ay + 1.1, az + 0.25 ], [ s * aw * 0.7, ay + 1.75, az + 0.45 ] ], 0.045, 10 ), ALU );
	add( 'body', tube( [ [ - aw * 0.7, ay + 1.75, az + 0.45 ], [ aw * 0.7, ay + 1.75, az + 0.45 ] ], 0.05, 10 ), ALU );
	add( 'body', cylinder( 0.3, 0.3, 0.2, 18 ).applyMatrix4( mat4( 0, ay + 1.88, az + 0.45 ) ), { color: WHITE, rough: 0.3 } );
	add( 'body', cylinder( 0.008, 0.012, 1.4, 6 ).applyMatrix4( mat4( aw * 0.6, ay + 2.45, az + 0.45 ) ), { color: WHITE, rough: 0.4 } );
	add( 'body', sphere( 0.04, 10, 8 ).applyMatrix4( mat4( - aw * 0.6, ay + 1.86, az + 0.45 ) ), { color: 0xfff4dd, rough: 0.1, pattern: PAT.lamp } );
	// a bench aft and dry boxes lashed down forward of the console
	add( 'body', roundedBox( 1.3, 0.42, 0.55, 0.06, 3 ).applyMatrix4( mat4( 0, floorY + 0.21, lines.zAt( 0.1 ) ) ), { color: WHITE, rough: 0.25, pattern: PAT.deck } );
	add( 'body', roundedBox( 1.3, 0.12, 0.55, 0.05, 3 ).applyMatrix4( mat4( 0, floorY + 0.48, lines.zAt( 0.1 ) ) ), { color: WHITE, rough: 0.45, pattern: PAT.vinyl, anim: TINT.trim } );
	crate( add, - 0.32, floorY, lines.zAt( 0.68 ), 0.52, 0.4, 0.45, 0.05 );
	crate( add, 0.3, floorY, lines.zAt( 0.7 ), 0.48, 0.34, 0.4, - 0.08, 0xb8432a );
	crate( add, 0.0, floorY, lines.zAt( 0.76 ), 0.44, 0.3, 0.38, 0.12, 0x6a7a3a );
	for ( const s of [ 1, - 1 ] ) cleat( add, s * 0.25, lines.sheerY( 0.93 ) + 0.02, lines.zAt( 0.93 ) );
	navLights( add, lines, { t: 0.84, inset: - 0.02, lift: R * 0.95, stern: false } );

	// twin outboards on the transom
	const ty = lines.sheerY( 0 ), kz = lines.zAft;
	parts.drives = [];
	for ( const s of [ 1, - 1 ] ) {

		const ob = outboard( 1.0, ( ty - 0.05 ) - lines.keelY( 0 ) + 0.12, { cowlColor: 0x0b0c0e } );
		parts.drives.push( { kit: ob.kit, pivot: new Vector3( s * 0.42, ty - 0.05, kz - 0.12 ), maxTurn: 0.45, prop: ob.prop } );

	}

	anchors.nozzle = new Vector3( 0, lines.keelY( 0 ) - 0.2, kz - 0.65 );
	anchors.rooster = anchors.nozzle.clone().add( new Vector3( 0, 0.05, - 0.1 ) );
	anchors.roosters = [ new Vector3( 0.42, lines.keelY( 0 ) - 0.2, kz - 0.65 ), new Vector3( - 0.42, lines.keelY( 0 ) - 0.2, kz - 0.65 ) ];
	return finish( kit, glass, parts, anchors, lines, strips, def, { numT: 0.55, numH: 0.3, crew: [ { pose: 'drive', anchors: {} }, { pose: 'drive', anchors: { seat: new Vector3( 0.3, floorY + 0.78, bz + 0.02 ), wheel: new Vector3( 0.3, floorY + 1.05, cz - 0.4 ) } } ] } );

}

// ================================================================ centre console

function buildConsole( def, lines ) {

	const { kit, add } = newKit();
	const glass = newKit();
	const { strips, T } = addHull( add, lines, { n: 96, rail: { out: 0.04, up: 0.05 }, railMat: { color: 0xe8e8e8, rough: 0.35, pattern: PAT.rubber } } );
	const parts = {}, anchors = {};
	const depth = 0.72;
	const D = deckRows( lines, T, ( t ) => {

		const xs = lines.sheerX( t ), ys = lines.sheerY( t );
		const top = ys + 0.05;
		const gw = Math.max( 0.001, xs - mix( 0.03, 0.17, Math.min( 1, xs / 0.4 ) ) );
		const k = smooth( 0.035, 0.06, t ) * ( 1 - smooth( 0.84, 0.9, t ) );
		return deckProfile( xs, top, gw, top - depth * k, k, 0.05 * ( 1 - k ), 10 );

	} );
	add( 'body', stripGeometry( D.gunwale ), { color: WHITE, rough: 0.25, pattern: PAT.deck } );
	for ( const g of stripGeometry( D.inner, { heal: true } ) ) {

		// the sole non-skid, the cockpit liner gloss
		const [ sole, liner ] = splitTris( g, ( x, y, z ) => y < lines.sheerY( lines.tAtSheerZ( z ) ) + 0.05 - depth + 0.05 );
		add( 'body', sole, { color: 0xdedfe0, rough: 0.8, pattern: PAT.nonskid } );
		add( 'body', liner, { color: WHITE, rough: 0.25, pattern: PAT.deck } );

	}

	closeTransom( add, strips, D, { color: WHITE, rough: 0.3, pattern: PAT.bottom } );
	const floorY = lines.sheerY( 0.45 ) + 0.05 - depth;
	// the console, its screen, the helm
	const cz = lines.zAt( 0.52 );
	add( 'body', roundedBox( 1.15, 1.15, 1.0, 0.12, 3 ).applyMatrix4( mat4( 0, floorY + 0.575, cz ) ), { color: WHITE, rough: 0.22, pattern: PAT.deck } );
	add( 'body', roundedBox( 1.0, 0.08, 0.48, 0.03, 2 ).applyMatrix4( mat4( 0, floorY + 1.18, cz - 0.2, - 0.5 ) ), { color: 0x101112, rough: 0.3, pattern: PAT.carbon } );
	for ( const x of [ - 0.24, 0.24 ] ) add( 'body', box( 0.4, 0.006, 0.24 ).applyMatrix4( mat4( x, floorY + 1.22, cz - 0.18, - 0.5 ) ), { color: 0x050505, rough: 0.1, pattern: PAT.lcd } );
	add( 'body', steeringWheel( 0.2 ).map( ( g ) => g.applyMatrix4( mat4( - 0.2, floorY + 1.14, cz - 0.52, 0.4 ) ) ), { color: 0xc8ccd0, rough: 0.15, metal: 1, pattern: PAT.chrome } );
	anchors.wheel = new Vector3( - 0.2, floorY + 1.14, cz - 0.52 );
	add( 'body', roundedBox( 0.14, 0.12, 0.2, 0.03, 2 ).applyMatrix4( mat4( 0.32, floorY + 1.12, cz - 0.52 ) ), ALU );
	for ( let i = - 1; i <= 1; i ++ ) add( 'body', tube( [ [ 0.32 + i * 0.035, floorY + 1.16, cz - 0.55 ], [ 0.32 + i * 0.035, floorY + 1.34, cz - 0.48 ] ], 0.01, 6, { capEnd: true } ), CHROME );
	glass.add( 'g', windscreen( 0.62, 0.38, cz + 0.42, floorY + 1.13, 0.5, 0.25, 18 ), {} );
	// a seat in front of the console
	add( 'body', roundedBox( 0.9, 0.45, 0.45, 0.06, 3 ).applyMatrix4( mat4( 0, floorY + 0.225, cz + 0.75 ) ), { color: WHITE, rough: 0.25, pattern: PAT.deck } );
	add( 'body', roundedBox( 0.9, 0.12, 0.45, 0.05, 3 ).applyMatrix4( mat4( 0, floorY + 0.5, cz + 0.75 ) ), { color: WHITE, rough: 0.45, pattern: PAT.vinyl, anim: TINT.trim } );
	// the leaning post: two bolsters on a frame, a cooler under it
	const bz = cz - 1.15;
	bolster( add, - 0.32, floorY, bz );
	bolster( add, 0.32, floorY, bz );
	anchors.seat = new Vector3( - 0.32, floorY + 0.78, bz + 0.02 );
	anchors.footY = floorY;
	anchors.helmEye = new Vector3( - 0.32, floorY + 1.66, bz + 0.12 );
	// the T-top: four alloy legs, the hardtop, rod holders along its aft edge, a spreader light
	const ty0 = floorY + 2.25, tz0 = bz - 0.25, tz1 = cz + 0.45;
	for ( const s of [ 1, - 1 ] ) for ( const z of [ tz0 + 0.1, tz1 - 0.1 ] ) add( 'body', tube( [ [ s * 0.5, floorY + 1.0, z ], [ s * 0.62, ty0 - 0.08, z ] ], 0.035, 10 ), ALU );
	add( 'body', roundedBox( 1.75, 0.09, tz1 - tz0 + 0.35, 0.04, 3 ).applyMatrix4( mat4( 0, ty0, ( tz0 + tz1 ) / 2 ) ), { color: WHITE, rough: 0.25, pattern: PAT.deck } );
	add( 'body', roundedBox( 1.6, 0.012, tz1 - tz0 + 0.2, 0.006, 1 ).applyMatrix4( mat4( 0, ty0 + 0.05, ( tz0 + tz1 ) / 2 ) ), { color: WHITE, rough: 0.3, pattern: PAT.deck, anim: TINT.secondary } );
	for ( let i = 0; i < 5; i ++ ) add( 'body', cylinder( 0.022, 0.022, 0.24, 8, 1, true ).applyMatrix4( mat4( - 0.6 + i * 0.3, ty0 + 0.14, tz0 - 0.05, - 0.35 ) ), ALU );
	add( 'body', cylinder( 0.06, 0.06, 0.05, 12 ).applyMatrix4( mat4( 0, ty0 - 0.06, tz0 + 0.1 ) ), { color: 0xfff4dd, rough: 0.1, pattern: PAT.lamp } );
	add( 'body', cylinder( 0.008, 0.012, 1.6, 6 ).applyMatrix4( mat4( 0.75, ty0 + 0.8, tz0 + 0.2, 0, 0, - 0.12 ) ), { color: WHITE, rough: 0.4 } );
	// cargo lashed on the foredeck (the boat for the delivery jobs)
	const fy = lines.sheerY( 0.74 ) + 0.05 - depth;
	crate( add, - 0.35, fy, lines.zAt( 0.74 ), 0.56, 0.42, 0.48, 0.05 );
	crate( add, 0.35, fy, lines.zAt( 0.73 ), 0.52, 0.38, 0.46, - 0.06, 0xb8432a );
	// hardware: cleats, grab rails, nav lights
	for ( const s of [ 1, - 1 ] ) {

		cleat( add, s * ( lines.sheerX( 0.9 ) - 0.14 ), lines.sheerY( 0.9 ) + 0.06, lines.zAt( 0.9 ) );
		cleat( add, s * ( lines.sheerX( 0.05 ) - 0.16 ), lines.sheerY( 0.05 ) + 0.06, lines.zAt( 0.05 ) );
		grabRail( add, s * ( lines.sheerX( 0.5 ) - 0.12 ), lines.sheerY( 0.5 ) + 0.05, cz - 0.6, cz + 0.6 );

	}

	add( 'body', tube( [ [ 0.35, lines.sheerY( 0.9 ) + 0.06, lines.zAt( 0.86 ) ], [ 0.3, lines.sheerY( 0.95 ) + 0.5, lines.zAt( 0.94 ) ], [ 0, lines.sheerY( 0.99 ) + 0.55, lines.zBow - 0.15 ], [ - 0.3, lines.sheerY( 0.95 ) + 0.5, lines.zAt( 0.94 ) ], [ - 0.35, lines.sheerY( 0.9 ) + 0.06, lines.zAt( 0.86 ) ] ], 0.018, 8 ), CHROME );
	navLights( add, lines, { t: 0.82, inset: 0.1, lift: 0.06, stern: false } );

	// triple outboards on a bracket
	const ty = lines.sheerY( 0 ) - 0.1, kz = lines.zAft;
	add( 'body', roundedBox( 2.0, 0.5, 0.5, 0.05, 2 ).applyMatrix4( mat4( 0, ty - 0.2, kz - 0.25 ) ), { color: WHITE, rough: 0.3, pattern: PAT.deck } );
	parts.drives = [];
	for ( const x of [ - 0.72, 0, 0.72 ] ) {

		const ob = outboard( 1.15, ( ty - 0.05 ) - lines.keelY( 0 ) + 0.1, { cowlColor: 0xf2f2f2, cowlTint: TINT.none } );
		parts.drives.push( { kit: ob.kit, pivot: new Vector3( x, ty - 0.05, kz - 0.55 ), maxTurn: 0.45, prop: ob.prop } );

	}

	anchors.nozzle = new Vector3( 0, lines.keelY( 0 ) - 0.2, kz - 1.05 );
	anchors.rooster = anchors.nozzle.clone().add( new Vector3( 0, 0.05, - 0.1 ) );
	anchors.roosters = [ - 0.72, 0, 0.72 ].map( ( x ) => new Vector3( x, lines.keelY( 0 ) - 0.2, kz - 1.05 ) );
	return finish( kit, glass, parts, anchors, lines, strips, def, { numT: 0.62, numH: 0.4, crew: [ { pose: 'drive', anchors: {} } ] } );

}

// ================================================================ F1 tunnel boat

function buildTunnel( def, lines ) {

	const { kit, add } = newKit();
	const glass = newKit();
	const parts = {}, anchors = {};
	const p = def.hull;
	const sw = p.B / 2 - p.tunnel / 2 - 0.02;
	const xc = p.B / 2 - sw / 2;
	const sp = new CraftLines( { ...p, B: sw, tunnel: 0, pad: 0, transomFrac: 0.95, tMax: 0.55, bowPow: 1.3, bowRound: 1.0, chineFrac0: 0.75, chineFrac1: 0.5, strakes: 1 } );
	sp.solveFlotation( def.mass / 2 );
	let stripsAll = null;
	for ( const s of [ 1, - 1 ] ) {

		const { strips } = addHull( add, sp, { n: 80, rail: null, xOff: s * xc } );
		stripsAll = strips;

	}

	// the deck over the tunnel: flat between the sponsons, rising into the nose
	const T = stations( 80 );
	const deck = [], roof = [];
	for ( const t of T ) {

		const z = sp.zAt( t );
		const xo = xc + sp.sheerX( t ), xi = xc - sp.sheerX( t );
		const ys = sp.sheerY( t ) + 0.01;
		const split = smooth( 0.78, 0.86, t );
		const row = [];
		const N = 12;
		for ( let i = 0; i <= N; i ++ ) {

			const u = i / N, x = mix( xo, 0, u );
			const over = smooth( xi + 0.04, xi - 0.06, x );
			let y = ys + 0.05 * Math.sin( u * Math.PI / 2 );
			y = mix( y, sp.sheerY( t ) - 0.22, over * split );
			row.push( [ Math.max( 0, x ), y, z ] );

		}

		row[ N ][ 0 ] = 0;
		deck.push( row );
		const ry = sp.sheerY( t ) - 0.25;
		roof.push( [ [ xi, ry, z ], [ xi * 0.5, ry + 0.03, z ], [ 0, ry + 0.04, z ] ] );

	}

	add( 'body', stripGeometry( deck, { heal: true } ), { color: WHITE, rough: 0.25, pattern: PAT.deck } );
	add( 'body', stripGeometry( roof ), { color: 0x16171a, rough: 0.5 } );
	const skirt = T.map( ( t ) => {

		const z = sp.zAt( t ), xi = xc - sp.sheerX( t ) * 0.98;
		return [ [ xi, sp.sheerY( t ), z ], [ xi, sp.sheerY( t ) - 0.22, z ] ];

	} );
	add( 'body', stripGeometry( skirt ), { color: WHITE, rough: 0.25, pattern: PAT.hull } );
	add( 'body', box( p.B - 0.08, 0.26, 0.03 ).applyMatrix4( mat4( 0, sp.sheerY( 0 ) - 0.1, sp.zAft + 0.015 ) ), { color: WHITE, rough: 0.3, pattern: PAT.bottom } );

	// the safety cell under its canopy, well forward
	const cz0 = sp.zAt( 0.34 ), cz1 = sp.zAt( 0.7 ), cy = sp.sheerY( 0.5 ) + 0.05;
	const capFn = ( u ) => {

		const k = Math.sin( Math.min( 1, u / 0.3 ) * Math.PI / 2 ) * ( 1 - 0.75 * smooth( 0.55, 1, u ) );
		return { z: mix( cz0, cz1, u ), cx: 0, cy, a: 0.1 + 0.36 * k, b: 0.06 + 0.4 * k, n: 2.4 };

	};

	// the tub up to a clean rim (a fixed angle round the section, so it follows the cell's taper), and
	// the canopy's glass nose ahead of the driver
	const RIM = 0.35;
	const [ tub ] = superLoft( capFn, { rows: 28, cols: 10, th1: RIM } );
	healCentreline( tub );
	add( 'body', [ tub, mirrorX( tub ) ], { color: WHITE, rough: 0.25, pattern: PAT.cowl, anim: TINT.primary } );
	const [ nose ] = superLoft( ( u ) => capFn( mix( 0.42, 1, u ) ), { rows: 18, cols: 8, th0: RIM } );
	healCentreline( nose );
	glass.add( 'g', [ nose, mirrorX( nose ) ], {} );
	const rim = [];
	for ( let i = 0; i <= 28; i ++ ) {

		const s = capFn( i / 28 );
		const [ x, y ] = superPoint( s.a, s.b, s.n, RIM );
		rim.push( [ x, s.cy + y, s.z ] );

	}

	for ( const sx of [ 1, - 1 ] ) add( 'body', tube( rim.map( ( [ x, y, z ] ) => [ sx * x, y, z ] ), 0.014, 6 ), { color: 0x0f1012, rough: 0.3, pattern: PAT.carbon } );

	for ( const u of [ 0.18, 0.42 ] ) {

		const s = capFn( u ), pts = [];
		for ( let j = 0; j <= 14; j ++ ) {

			const th = - 0.1 + ( Math.PI + 0.2 ) * j / 14;
			pts.push( [ Math.cos( th ) * s.a * 1.02, s.cy + Math.max( 0.16, Math.sin( th ) * s.b * 1.02 ), s.z ] );

		}

		add( 'body', tube( pts, 0.012, 6 ), { color: 0x0f1012, rough: 0.3, pattern: PAT.carbon } );

	}

	anchors.seat = new Vector3( 0, cy - 0.12, sp.zAt( 0.44 ) );
	anchors.wheel = new Vector3( 0, cy + 0.26, sp.zAt( 0.44 ) + 0.5 );
	anchors.footY = cy - 0.25;
	anchors.helmEye = new Vector3( 0, cy + 0.52, sp.zAt( 0.44 ) );
	// the aerofoil between the sponson bows, and a headrest fairing behind the cell
	add( 'body', wing( p.tunnel + 0.05, 0.5, 0.05 ).map( ( g ) => g.applyMatrix4( mat4( 0, sp.sheerY( 0.9 ) - 0.05, sp.zAt( 0.9 ), - 0.06 ) ) ), { color: 0x0f1012, rough: 0.3, pattern: PAT.carbon } );
	const [ fair ] = superLoft( ( u ) => {

		const k = Math.sin( Math.min( 1, u / 0.4 ) * Math.PI / 2 ) * ( 1 - smooth( 0.7, 1, 1 - u ) * 0 );
		return { z: mix( sp.zAt( 0.1 ), cz0 + 0.1, u ), cx: 0, cy: sp.sheerY( 0.3 ), a: 0.05 + 0.2 * k, b: 0.04 + 0.22 * k * ( 1 - 0.6 * ( 1 - u ) ), n: 2.4 };

	}, { rows: 14, cols: 12 } );
	healCentreline( fair );
	add( 'body', [ fair, mirrorX( fair ) ], { color: WHITE, rough: 0.25, pattern: PAT.cowl, anim: TINT.secondary } );
	navLights( add, sp, { t: 0.82, inset: - 0.01, lift: 0.0, stern: false, xFn: ( t ) => xc + sp.sheerX( t ) - 0.04 } );

	// the race outboard: tall, on a transom bracket, a cleaver prop
	const ty = sp.sheerY( 0 ) - 0.05, kz = sp.zAft;
	add( 'body', roundedBox( 0.36, 0.3, 0.36, 0.03, 2 ).applyMatrix4( mat4( 0, ty - 0.12, kz - 0.17 ) ), ALU );
	const ob = outboard( 1.05, ( ty - 0.05 ) - sp.keelY( 0 ) + 0.06, { cowlColor: 0xffffff, cowlTint: TINT.primary } );
	parts.drives = [ { kit: ob.kit, pivot: new Vector3( 0, ty - 0.05, kz - 0.36 ), maxTurn: 0.5, prop: ob.prop } ];
	anchors.nozzle = new Vector3( 0, sp.keelY( 0 ) - 0.1, kz - 0.9 );
	anchors.rooster = anchors.nozzle.clone().add( new Vector3( 0, 0.05, - 0.1 ) );
	anchors.bowSpray = sponsonSpray( sp, xc, 0 );
	const hull = hullOnlyGeo( stripsAll, [ xc, - xc ] );
	return finish( kit, glass, parts, anchors, sp, null, def, { hull, numT: 0.25, numH: 0.2, crew: [ { pose: 'drive', anchors: {} } ] } );

}

// ================================================================ mahogany runabout

const MAHOGANY = 0x6b3a20, BURL = 0x3d1c0d, TEAK = 0x9a6a40;

function buildRunabout( def, lines ) {

	const { kit, add } = newKit();
	const glass = newKit();
	const { strips, T } = addHull( add, lines, { n: 96, rail: { out: 0.025, up: 0.03 }, topMat: { color: BURL, rough: 0.25, pattern: PAT.burl } } );
	const parts = {}, anchors = {};
	const c0 = 0.56, c1 = 0.76, depth = 0.46;
	const D = deckRows( lines, T, ( t ) => {

		const xs = lines.sheerX( t ), ys = lines.sheerY( t );
		const top = ys + 0.03;
		const gw = Math.max( 0.001, xs - mix( 0.02, 0.2, Math.min( 1, xs / 0.4 ) ) );
		const k = smooth( c0, c0 + 0.025, t ) * ( 1 - smooth( c1 - 0.025, c1, t ) );
		// the decks crowned, the foredeck most; the aft deck rises into the spine
		const crown = ( 0.07 + 0.08 * smooth( c1, 1, t ) ) * ( 1 - k );
		return deckProfile( xs, top, gw, top - depth * k, k, crown, 12 );

	} );
	add( 'body', stripGeometry( D.gunwale ), { color: BURL, rough: 0.25, pattern: PAT.burl } );
	for ( const g of stripGeometry( D.inner, { heal: true } ) ) {

		const [ low, deck ] = splitTris( g, ( x, y, z ) => y < lines.sheerY( lines.tAtSheerZ( z ) ) + 0.03 - 0.06 );
		add( 'body', deck, { color: MAHOGANY, rough: 0.3, pattern: PAT.wood } );
		const [ floor, sides ] = splitTris( low, ( x, y, z ) => y < lines.sheerY( lines.tAtSheerZ( z ) ) + 0.03 - depth + 0.04 );
		add( 'body', floor, { color: 0x2a1a14, rough: 0.9, pattern: PAT.fabric } );
		add( 'body', sides, { color: WHITE, rough: 0.45, pattern: PAT.vinyl, anim: TINT.trim } );

	}

	closeTransom( add, strips, D, { color: BURL, rough: 0.25, pattern: PAT.burl } );
	// chrome strips: a band down the stem, a strip each side of the foredeck's king plank
	add( 'body', tube( T.filter( ( t ) => t > 0.93 ).map( ( t ) => [ 0, lines.sheerY( t ) + 0.035 + 0.15 * ( 1 - smooth( c1, 1, t ) ) * 0, lines.zAt( t ) + 0.01 ] ).concat( [ [ 0, lines.sheerY( 1 ) - 0.1, lines.zBow + 0.02 ], [ 0, lines.sheerY( 1 ) - 0.35, lines.zBow - 0.02 ] ] ), 0.018, 8 ), CHROME );
	for ( const s of [ 1, - 1 ] ) {

		const pts = [];
		for ( let i = 0; i <= 16; i ++ ) {

			const t = mix( c1 + 0.01, 0.97, i / 16 );
			const xs = lines.sheerX( t );
			const u = Math.min( 1, 0.09 / Math.max( 0.01, xs ) );
			pts.push( [ s * 0.09 * ( 1 - smooth( 0.85, 0.97, t ) ), lines.sheerY( t ) + 0.03 + ( 0.07 + 0.08 * smooth( c1, 1, t ) ) * ( 1 - ( 1 - u ) * ( 1 - u ) ) + 0.004, lines.zAt( t ) ] );

		}

		add( 'body', tube( pts, 0.006, 6 ), CHROME );

	}

	// the cockpit: two red-and-cream bucket seats, a burl dash with chrome-ringed gauges, a wood-rimmed wheel
	const floorY = lines.sheerY( ( c0 + c1 ) / 2 ) + 0.03 - depth;
	const zc = lines.zAt( ( c0 + c1 ) / 2 );
	const seatZ = zc - 0.25;
	bucketSeat( add, - 0.36, floorY, seatZ, { w: 0.52, h: 0.3, back: 0.55 } );
	bucketSeat( add, 0.36, floorY, seatZ, { w: 0.52, h: 0.3, back: 0.55 } );
	anchors.seat = new Vector3( - 0.36, floorY + 0.37, seatZ + 0.02 );
	anchors.footY = floorY;
	const dz = lines.zAt( c1 - 0.03 ), dy = lines.sheerY( c1 ) + 0.03;
	add( 'body', roundedBox( 1.5, 0.3, 0.3, 0.06, 3 ).applyMatrix4( mat4( 0, dy - 0.16, dz - 0.05, - 0.3 ) ), { color: BURL, rough: 0.25, pattern: PAT.burl } );
	for ( const x of [ - 0.5, - 0.32, - 0.18, 0.18, 0.4 ] ) {

		add( 'body', cylinder( 0.05, 0.05, 0.03, 18 ).applyMatrix4( mat4( x, dy - 0.11, dz - 0.2, Math.PI / 2 - 0.3 ) ), CHROME );
		add( 'body', cylinder( 0.04, 0.04, 0.035, 18 ).applyMatrix4( mat4( x, dy - 0.11, dz - 0.2, Math.PI / 2 - 0.3 ) ), { color: 0xf2efe8, rough: 0.3 } );

	}

	const wheel = steeringWheel( 0.19 );
	add( 'body', wheel.slice( 0, 1 ).map( ( g ) => g.applyMatrix4( mat4( - 0.36, floorY + 0.68, dz - 0.38, 0.35 ) ) ), { color: MAHOGANY, rough: 0.3, pattern: PAT.wood } );
	add( 'body', wheel.slice( 1 ).map( ( g ) => g.applyMatrix4( mat4( - 0.36, floorY + 0.68, dz - 0.38, 0.35 ) ) ), CHROME );
	anchors.wheel = new Vector3( - 0.36, floorY + 0.68, dz - 0.38 );
	anchors.helmEye = new Vector3( - 0.36, floorY + 1.1, seatZ );
	// the wrap-round screen in a chrome frame, wrapping back along both sides of the cockpit
	const sw = lines.sheerX( c1 ) - 0.1;
	glass.add( 'g', windscreen( sw, 0.3, lines.zAt( c1 ) + 0.05, dy, 0.85, 0.75, 28 ), {} );
	const fr = [];
	for ( let j = 0; j <= 28; j ++ ) {

		const u = j / 28 * 2 - 1;
		fr.push( [ u * sw * 0.94, dy + 0.3, lines.zAt( c1 ) + 0.05 - 0.75 * u * u - 0.3 * Math.tan( 0.85 ) ] );

	}

	add( 'body', tube( fr, 0.012, 6 ), CHROME );
	for ( const s of [ 1, - 1 ] ) add( 'body', tube( [ [ s * sw, dy, lines.zAt( c1 ) + 0.05 - 0.75 ], [ s * sw * 0.94, dy + 0.3, lines.zAt( c1 ) + 0.05 - 0.75 - 0.3 * Math.tan( 0.85 ) ] ], 0.012, 6 ), CHROME );

	// the engine-deck spine: a raised rounded hood from the cockpit to the transom, a pale inlay, chrome edges
	const zS0 = lines.zAt( 0.015 ), zS1 = lines.zAt( c0 + 0.01 );
	const spineFn = ( u ) => {

		const t = mix( 0.015, c0 + 0.01, u );
		const k = Math.sin( Math.min( 1, u / 0.1 ) * Math.PI / 2 ) * ( 1 - 0.5 * smooth( 0.85, 1, u ) );
		return { z: mix( zS0, zS1, u ), cx: 0, cy: lines.sheerY( t ) + 0.08, a: 0.06 + 0.36 * k, b: 0.02 + 0.13 * k, n: 2.6 };

	};

	const [ spine, sEnd ] = superLoft( spineFn, { rows: 24, cols: 14, capEnd: true } );
	healCentreline( spine );
	add( 'body', [ spine, mirrorX( spine ), sEnd, sEnd && mirrorX( sEnd ) ], { color: BURL, rough: 0.25, pattern: PAT.burl } );
	const inlay = [];
	for ( let i = 0; i <= 20; i ++ ) {

		const s = spineFn( 0.04 + 0.92 * i / 20 );
		inlay.push( [ [ - s.a * 0.45, s.cy + s.b * 0.97, s.z ], [ 0, s.cy + s.b * 1.005, s.z ], [ s.a * 0.45, s.cy + s.b * 0.97, s.z ] ] );

	}

	add( 'body', stripGeometry( inlay, { heal: true } ), { color: 0xa87a52, rough: 0.3, pattern: PAT.wood } );
	for ( const s of [ 1, - 1 ] ) add( 'body', tube( inlay.map( ( r ) => [ r[ s > 0 ? 2 : 0 ][ 0 ], r[ 0 ][ 1 ] + 0.004, r[ 0 ][ 2 ] ] ), 0.006, 6 ), CHROME );
	// the engine vents in the spine's flanks
	for ( const s of [ 1, - 1 ] ) for ( let i = 0; i < 4; i ++ ) {

		const sf = spineFn( 0.55 + i * 0.07 );
		add( 'body', roundedBox( 0.02, 0.04, 0.16, 0.008, 1 ).applyMatrix4( mat4( s * sf.a * 0.88, sf.cy + sf.b * 0.35, sf.z, 0, 0, s * 0.5 ) ), { color: 0x0b0b0c, rough: 0.5 } );

	}

	// stern: a teak swim platform on chrome brackets, two chrome grab handles, twin exhausts, a flagstaff
	const pz = lines.zAft - 0.38, py = 0.2;
	add( 'body', roundedBox( lines.sheerX( 0 ) * 1.7, 0.06, 0.7, 0.2, 3 ).applyMatrix4( mat4( 0, py, pz + 0.05 ) ), { color: TEAK, rough: 0.35, pattern: PAT.wood } );
	add( 'body', roundedBox( lines.sheerX( 0 ) * 1.72, 0.025, 0.72, 0.2, 3 ).applyMatrix4( mat4( 0, py - 0.04, pz + 0.05 ) ), CHROME );
	for ( const s of [ 1, - 1 ] ) {

		add( 'body', tube( [ [ s * 0.3, py, pz + 0.38 ], [ s * 0.3, py - 0.05, lines.zAft + 0.02 ] ], 0.02, 6 ), CHROME );
		add( 'body', tube( [ [ s * 0.22, py + 0.03, pz - 0.1 ], [ s * 0.22, lines.sheerY( 0 ) + 0.1, lines.zAft - 0.05 ], [ s * 0.22, lines.sheerY( 0.04 ) + 0.18, lines.zAt( 0.04 ) ], [ s * 0.22, lines.sheerY( 0.07 ) + 0.06, lines.zAt( 0.07 ) ] ], 0.018, 8 ), CHROME );

	}

	exhausts( add, lines, [ 0.62, - 0.62 ], 0.32 );
	add( 'body', cylinder( 0.012, 0.016, 0.9, 8 ).applyMatrix4( mat4( 0, lines.sheerY( 0 ) + 0.45 + 0.13, lines.zAft + 0.08, - 0.25 ) ), CHROME );
	add( 'body', box( 0.005, 0.22, 0.34 ).applyMatrix4( mat4( 0, lines.sheerY( 0 ) + 0.95, lines.zAft - 0.1, - 0.25 ) ), { color: WHITE, rough: 0.8, pattern: PAT.fabric, anim: TINT.trim } );
	// chrome cleats and fairleads along the decks
	for ( const s of [ 1, - 1 ] ) for ( const t of [ 0.05, 0.42, 0.86 ] ) cleat( add, s * ( lines.sheerX( t ) - 0.08 ), lines.sheerY( t ) + 0.035, lines.zAt( t ) );
	add( 'body', cylinder( 0.02, 0.03, 0.14, 10 ).applyMatrix4( mat4( 0, lines.sheerY( 0.96 ) + 0.18, lines.zAt( 0.96 ) ) ), CHROME );
	navLights( add, lines, { t: 0.82, inset: 0.06, lift: 0.04, stern: false } );

	// shaft drive: the strut and prop under the hull, the rudder aft of it
	const ky = lines.keelY( 0.1 ), kz = lines.zAt( 0.1 );
	add( 'body', box( 0.025, 0.24, 0.12 ).applyMatrix4( mat4( 0, ky - 0.1, kz - 0.25 ) ), CHROME );
	add( 'body', tube( [ [ 0, ky + 0.05, kz + 0.6 ], [ 0, ky - 0.16, kz - 0.32 ] ], 0.025, 8 ), CHROME );
	const propPart = { kit: newKit().kit, pivot: new Vector3( 0, ky - 0.18, kz - 0.38 ), maxTurn: 0, prop: { geo: mergeParts( propeller( 0.2, 3 ), { color: 0xd8b060, rough: 0.15, metal: 1, pattern: PAT.chrome } ), pos: new Vector3( 0, 0, 0 ) } };
	propPart.kit.add( 'p', box( 0.001, 0.001, 0.001 ), {} );
	const { kit: rk, add: ra } = newKit();
	ra( 'p', extrudeProfile( [ [ 0.05, 0.08 ], [ 0.05, - 0.2 ], [ - 0.32, - 0.22 ], [ - 0.3, 0.06 ] ], 0.025 ), CHROME );
	ra( 'p', cylinder( 0.02, 0.02, 0.3, 8 ).applyMatrix4( mat4( 0, 0.15, 0 ) ), CHROME );
	parts.drives = [ propPart, { kit: rk, pivot: new Vector3( 0, ky - 0.02, lines.zAft + 0.25 ), maxTurn: 0.5 } ];
	anchors.nozzle = new Vector3( 0, ky - 0.18, lines.zAft - 0.1 );
	anchors.rooster = anchors.nozzle.clone().add( new Vector3( 0, 0.1, - 0.3 ) );
	return finish( kit, glass, parts, anchors, lines, strips, def, { numT: 0.3, numH: 0.0, crew: [ { pose: 'drive', anchors: {} } ] } );

}

export { closeTransom, splitTris };

export const MORE_BUILDS = { rib: buildRib, console: buildConsole, tunnel: buildTunnel, runabout: buildRunabout };

export function buildMoreBoat( def, lines ) {

	const b = MORE_BUILDS[ def.build ];
	if ( ! b ) throw new Error( 'unknown boat build ' + def.build );
	return b( def, lines );

}

