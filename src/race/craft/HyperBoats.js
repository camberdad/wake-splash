import { Vector3 } from '../../engine/index.js';
import { box, roundedBox, cylinder, sphere, mat4 } from '../../world/boat/GeoKit.js';
import { superLoft, tube, gridSurface, mirrorX, healCentreline, extrudeProfile, capPolygon } from './Loft.js';
import { stripGeometry, stations } from './HullMesh.js';
import { CraftLines } from './CraftLines.js';
import { PAT, TINT } from './CraftMaterial.js';
import { navLights } from './Fittings.js';
import { newKit, propeller, mergeParts, addHull, hullOnlyGeo, cleat, sideVents, sponsonSpray, finish, wing, smooth, mix, WHITE } from './RaceBoats.js';
import { v8, zoomies, bucketSeat, dash, CHROME, ALU, CARBON, DECK, BOTTOM } from './SuperBoats.js';

// The end-game boats (v1.9), drawn from race photographs: every one of them is built from lofted
// sections (no boxes for the hull), and painted by the craft material with its HD layer on (def.hd:
// panel seams and fasteners, worn edges, waterline grime, pearl; see CraftMaterial.js).
//
//   turbine    an unlimited hydroplane: two long sponsons and the wing deck between them, the driver's
//              capsule forward under a glass canopy, the horse-collar intake behind it feeding the
//              turbine, the exhaust aft, a high wing on twin fins at the transom corners with its stays
//   fuelhydro  a top-fuel drag hydro: a needle hull on short sponsons, an enclosed capsule up front
//              under a black canopy, the blown fuel motor out in the air behind it with sixteen
//              zoomie pipes, a tall wing on struts at the stern
//   megacat    a 60 ft offshore hyper cat: the supercat's tunnel hull stretched, a wrap-round glass
//              canopy over six seats, and the twin blown engines on show under glass bubble hatches
//
// The shapes are tunable per craft: each builder reads its LOOK defaults (below), overridden by
// def.look in Vehicles.js; colours come from the livery as usual.

const PAINT = ( tint = TINT.primary ) => ( { color: WHITE, rough: 0.2, pattern: PAT.cowl, anim: tint } );
const HULL = { color: WHITE, rough: 0.25, pattern: PAT.hull };
const DARK = { color: 0x0b0c0e, rough: 0.6 };
const SOOT = { color: 0x3a3632, rough: 0.45, metal: 1, pattern: PAT.alu };

export const LOOK = {
	turbine: {
		sponson: { L: 5.0, B: 0.8, tMax: 0.45, transomFrac: 0.9, bowPow: 1.75, bowRound: 1.05, sheerY0: 0.46, sheerYm: 0.5, sheerY1: 0.66, keelY: - 0.12, rocker0: 0.5, stemY: 0.36, deadrise0: 4, deadrise1: 18, chineFrac0: 0.93, chineFrac1: 0.78, strakes: 0, flare: 1.05 },
		deckY: 0.62, // the wing deck's height
		transomHalf: 1.75, // half-width of the hull at the transom
		pod: { halfW: 0.44, height: 0.36, nose: 0.25, len: 2.9 }, // the driver's capsule
		intake: { a: 0.47, b: 0.35, y: 1.3 }, // the horse collar (half-width, half-height, centre)
		fin: { top: 1.95, inset: 0.18 }, // the tail fins (top height, in from the corners)
		wing: { chord: 0.78, th: 0.11, rake: 0.08 },
	},
	fuelhydro: {
		sponson: { L: 3.5, B: 0.56, tMax: 0.45, transomFrac: 0.92, bowPow: 1.9, bowRound: 1.05, sheerY0: 0.42, sheerYm: 0.45, sheerY1: 0.58, keelY: - 0.1, rocker0: 0.5, stemY: 0.3, deadrise0: 4, deadrise1: 16, chineFrac0: 0.93, chineFrac1: 0.8, strakes: 0, flare: 1.05 },
		deckY: 0.56,
		bodyHalf: 0.56, // the afterplane's half-width
		capsule: { halfW: 0.42, height: 0.5, len: 2.4 },
		engine: { t: 0.48, len: 0.95 }, // station (0 transom .. 1 bow) and block length
		wing: { span: 1.9, chord: 0.95, th: 0.12, y: 2.05, rake: 0.14 },
	},
	megacat: {
		cockpit: [ 0.42, 0.62 ], // stations of the tub
		bubble: { a: 0.5, b: 0.5, len: 0.17 }, // the engine hatches' glass (fraction of the length)
		engineX: 0.66,
	},
};

const look = ( def ) => {

	const base = LOOK[ def.build ];
	const o = { ...base };
	for ( const k in def.look || {} ) o[ k ] = typeof base[ k ] === 'object' && ! Array.isArray( base[ k ] ) ? { ...base[ k ], ...def.look[ k ] } : def.look[ k ];
	return o;

};

// ---------------------------------------------------------------- shared pieces

// a lofted body from half-sections: sections = [ { z, pts: [ [ x, y ], ... ] } ] stern -> bow, the
// points from the keel / centreline bottom round the side to the centreline top; split into bands of
// columns (each band [ from, to, opts ]) so the bottom, sides and deck take their own paint
function loftBands( add, sections, bands, { heal = true } = {} ) {

	for ( const [ c0, c1, opts ] of bands ) {

		const rows = sections.map( ( s ) => s.pts.slice( c0, c1 + 1 ).map( ( [ x, y ] ) => [ x, y, s.z ] ) );
		add( 'body', stripGeometry( rows, { heal: heal && c1 === sections[ 0 ].pts.length - 1 } ), opts );

	}

}

// close a lofted body's end (the half outline mirrored), facing dir (-1 aft, 1 forward)
function capSection( add, s, dir, opts ) {

	const half = s.pts.map( ( [ x, y ] ) => [ x, y, s.z ] );
	const back = half.filter( ( p, i ) => ! ( ( i === 0 || i === half.length - 1 ) && Math.abs( p[ 0 ] ) < 1e-6 ) );
	const ring = [ ...half, ...back.reverse().map( ( [ x, y, z ] ) => [ - x, y, z ] ) ];
	const c = capPolygon( ring, [ 0, 0, dir ] );
	if ( c ) add( 'body', c, opts );

}

// keep the triangles of g whose centroid passes test( x, y, z )
function keepTris( g, test ) {

	const pos = g.attributes.position.array, idx = g.index.array, keep = [];
	for ( let t = 0; t < idx.length; t += 3 ) {

		const a = idx[ t ] * 3, b = idx[ t + 1 ] * 3, c = idx[ t + 2 ] * 3;
		if ( test( ( pos[ a ] + pos[ b ] + pos[ c ] ) / 3, ( pos[ a + 1 ] + pos[ b + 1 ] + pos[ c + 1 ] ) / 3, ( pos[ a + 2 ] + pos[ b + 2 ] + pos[ c + 2 ] ) / 3 ) ) keep.push( idx[ t ], idx[ t + 1 ], idx[ t + 2 ] );

	}

	const out = g.clone();
	out.setIndex( keep );
	return out;

}

// a ring (tube) round an ellipse in the x-y plane at z
function ellipseRing( a, b, cy, z, r, n = 32 ) {

	const pts = [];
	for ( let i = 0; i <= n; i ++ ) {

		const th = i / n * Math.PI * 2;
		pts.push( [ Math.cos( th ) * a, cy + Math.sin( th ) * b, z ] );

	}

	return tube( pts, r, 8 );

}

// an ellipse disc in the x-y plane at z, facing dir
function ellipseDisc( a, b, cy, z, dir = 1, n = 32 ) {

	const pts = [];
	for ( let i = 0; i < n; i ++ ) {

		const th = i / n * Math.PI * 2;
		pts.push( [ Math.cos( th ) * a, cy + Math.sin( th ) * b, z ] );

	}

	return capPolygon( pts, [ 0, 0, dir ] );

}

// a rear-view mirror on a stalk, at (x, y, z), its glass facing aft
function mirror( add, x, y, z, s = 1 ) {

	add( 'body', tube( [ [ x - s * 0.12, y - 0.06, z + 0.06 ], [ x, y, z ] ], 0.012, 6 ), CARBON );
	add( 'body', roundedBox( 0.13, 0.08, 0.05, 0.02, 2 ).applyMatrix4( mat4( x + s * 0.03, y + 0.02, z ) ), PAINT( TINT.secondary ) );
	add( 'body', box( 0.11, 0.06, 0.004 ).applyMatrix4( mat4( x + s * 0.03, y + 0.02, z - 0.027 ) ), { color: 0x9aa6b0, rough: 0.05, metal: 1, pattern: PAT.chrome } );

}

// a surface drive: the shaft strut out of the transom and a cleaver prop (spins), at pivot
function surfaceDrive( r = 0.24, blades = 4, shaft = 0.6 ) {

	const { kit, add } = newKit();
	add( 'p', roundedBox( 0.12, 0.12, shaft, 0.04, 2 ).applyMatrix4( mat4( 0, 0, - shaft / 2 ) ), { color: 0x9ea3a8, rough: 0.25, metal: 1, pattern: PAT.alu } );
	add( 'p', extrudeProfile( [ [ 0.02, - 0.05 ], [ 0.02, - shaft * 0.7 ], [ - 0.22, - shaft * 0.75 ], [ - 0.18, - 0.12 ] ], 0.03 ), { color: 0x9ea3a8, rough: 0.25, metal: 1, pattern: PAT.alu } );
	const prop = { geo: mergeParts( propeller( r, blades, { cleaver: true, len: 0.12 } ), { color: 0xd8c08a, rough: 0.14, metal: 1, pattern: PAT.chrome } ), pos: new Vector3( 0, 0, - shaft - 0.05 ) };
	return { kit, prop };

}

// a rudder blade on a stock (swings), its leading edge at the pivot
function rudder( depth = 0.36, chord = 0.42 ) {

	const { kit, add } = newKit();
	add( 'p', extrudeProfile( [ [ 0.06, 0.04 ], [ 0.06, - chord + 0.06 ], [ - depth, - chord ], [ - depth + 0.04, 0.0 ] ], 0.024 ), { color: 0x9ea3a8, rough: 0.25, metal: 1, pattern: PAT.alu } );
	add( 'p', cylinder( 0.022, 0.022, 0.34, 10 ).applyMatrix4( mat4( 0, 0.2, 0 ) ), CHROME );
	return kit;

}

// a wing with end plates (span along x, at y, its centre chord at z, nose up by rake)
function endPlateWing( add, span, chord, th, y, z, rake, wingMat, plateMat ) {

	add( 'body', wing( span, chord, th ).map( ( g ) => g.applyMatrix4( mat4( 0, y, z, rake ) ) ), wingMat );
	for ( const s of [ 1, - 1 ] ) {

		add( 'body', extrudeProfile( [ [ y + 0.24, z + chord * 0.62 ], [ y + 0.3, z - chord * 0.62 ], [ y - 0.3, z - chord * 0.66 ], [ y - 0.22, z + chord * 0.5 ] ], 0.025 ).map( ( g ) => g.translate( s * ( span / 2 + 0.012 ), 0, 0 ) ), plateMat );

	}

}

// ================================================================ unlimited turbine hydroplane

function buildTurbine( def, lines ) {

	const P = look( def );
	const { kit, add } = newKit();
	const glass = newKit();
	const parts = {}, anchors = {};
	const L = def.hull.L, B = def.hull.B;
	const zA = - L / 2, zB = L / 2;
	const yD = P.deckY;

	// the sponsons: narrow mono hulls with crowned decks, moved forward so their bows are the boat's
	const sp = new CraftLines( P.sponson );
	sp.solveFlotation( def.mass * 0.3 );
	const xc = B / 2 - P.sponson.B / 2;
	const spZ = zB - sp.length / 2;
	let spStrips = null;
	for ( const s of [ 1, - 1 ] ) {

		spStrips = addHull( add, sp, { n: 90, rail: null, xOff: s * xc } ).strips;
		const deck = stations( 90 ).map( ( t ) => {

			const z = sp.zAt( t ), xs = sp.sheerX( t ), y = sp.sheerY( t );
			return [ [ xs, y, z ], [ xs * 0.94, y + 0.02, z ], [ xs * 0.6, y + 0.045, z ], [ 0, y + 0.055, z ] ];

		} );
		add( 'body', stripGeometry( deck, { heal: true } ).map( ( g ) => g.translate( s * xc, 0, 0 ) ), DECK );

	}

	for ( const g of kit.buckets.get( 'body' ) ) g.translate( 0, 0, spZ );
	const spAft = spZ + sp.zAft; // the sponsons' transoms (world z)
	const spT = ( z ) => sp.tAtSheerZ( z - spZ );
	const spInner = ( z ) => xc - sp.sheerX( spT( z ) ) * 0.96; // the sponson's inner sheer edge

	// the main body: the wide afterplane behind the sponsons (flat running bottom, the tunnel, the side
	// pods out to full width) and, between the sponsons, the wing deck with the tunnel under it; the
	// leading edge sharpens to a lip a little aft of the bows
	const zW = zB - 0.7;
	const sections = [];
	const NS = 70;
	for ( let i = 0; i <= NS; i ++ ) {

		const z = mix( zA, zW, i / NS );
		const f = smooth( spAft - 0.4, spAft + 0.9, z ); // 0 aft, 1 between the sponsons
		const lip = smooth( zW - 0.7, zW, z );
		const wAft = mix( P.transomHalf, B / 2 - 0.02, smooth( zA, spAft, z ) );
		const w = mix( wAft, spInner( Math.min( z, spZ + sp.zBow - 0.01 ) ), f );
		const yb = mix( 0.13, 0.4, f ); // the afterplane / tunnel roof
		const ab = mix( 0.48, 0.0, f ); // the running bottom's half-width
		const yTop = mix( yD, yD - 0.08, lip ), yLo = mix( yb, yD - 0.13, lip );
		const yRoof = mix( 0.4, yLo, lip );
		const pts = [
			[ 0, mix( yb, yLo, lip ) ], [ ab * 0.5, mix( yb, yLo, lip ) ], [ ab, mix( yb, yLo, lip ) ],
			[ mix( ab + 0.12, w * 0.4, f ), mix( mix( yb + 0.22, yb, f ), yLo, lip ) ],
			[ mix( w - 0.4, w * 0.75, f ), mix( 0.38, yRoof, f ) ],
			[ mix( w - 0.12, w - 0.02, f ), mix( 0.3, yRoof + 0.01, f ) ],
			[ w, mix( 0.32, yRoof + 0.02, f ) ],
			[ w, mix( yTop - 0.06, yTop - 0.04, f ) ],
			[ w - 0.035, yTop ], [ w * 0.75, yTop + 0.03 ], [ w * 0.45, yTop + 0.045 ], [ w * 0.2, yTop + 0.05 ], [ 0, yTop + 0.05 ],
		];
		sections.push( { z, pts } );

	}

	loftBands( add, sections, [ [ 0, 6, BOTTOM ], [ 6, 8, HULL ], [ 8, 12, DECK ] ] );
	capSection( add, sections[ 0 ], - 1, BOTTOM );

	// the driver's capsule: a long nose pod between the sponsons, its glass canopy, the carbon spine
	const pod = P.pod;
	const pz1 = zB - pod.nose, pz0 = pz1 - pod.len;
	const podFn = ( u ) => {

		const k = Math.max( 0.05, Math.pow( Math.sin( Math.min( 1, ( 1 - u ) / 0.5 ) * Math.PI / 2 ), 0.7 ) );
		return { z: mix( pz0, pz1, u ), cx: 0, cy: mix( yD + 0.12, yD - 0.02, u ), a: pod.halfW * k, b: pod.height * mix( k, Math.sqrt( k ), 0.5 ), n: 2.4 };

	};

	const [ podG ] = superLoft( podFn, { rows: 40, cols: 18 } );
	healCentreline( podG );
	const cg0 = mix( pz0, pz1, 0.12 ), cg1 = mix( pz0, pz1, 0.62 );
	const isGlass = ( x, y, z ) => z > cg0 && z < cg1 && y > podFn( ( z - pz0 ) / pod.len ).cy + 0.05;
	for ( const g of [ podG, mirrorX( podG ) ] ) {

		add( 'body', keepTris( g, ( x, y, z ) => ! isGlass( x, y, z ) ), PAINT( TINT.secondary ) );
		glass.add( 'g', keepTris( g, isGlass ), {} );

	}

	// canopy frame: the hoops at each end of the glass and a spine over it
	for ( const zz of [ cg0, cg1 ] ) {

		const s = podFn( ( zz - pz0 ) / pod.len ), pts = [];
		for ( let j = 0; j <= 18; j ++ ) {

			const th = 0.25 + ( Math.PI - 0.5 ) * j / 18;
			pts.push( [ Math.cos( th ) * s.a * 1.015, s.cy + Math.sin( th ) * s.b * 1.015, zz ] );

		}

		add( 'body', tube( pts, 0.02, 6 ), CARBON );

	}

	const spine = [];
	for ( let i = 0; i <= 12; i ++ ) {

		const zz = mix( cg0, cg1, i / 12 ), s = podFn( ( zz - pz0 ) / pod.len );
		spine.push( [ 0, s.cy + s.b * 1.012, zz ] );

	}

	add( 'body', tube( spine, 0.016, 6 ), CARBON );
	const pm = podFn( ( mix( cg0, cg1, 0.55 ) - pz0 ) / pod.len );
	for ( const s of [ 1, - 1 ] ) mirror( add, s * ( pm.a + 0.08 ), pm.cy + 0.08, mix( cg0, cg1, 0.6 ), s );
	const seatZ = mix( cg0, cg1, 0.3 );
	anchors.seat = new Vector3( 0, podFn( ( seatZ - pz0 ) / pod.len ).cy - 0.16, seatZ );
	anchors.wheel = new Vector3( 0, anchors.seat.y + 0.32, seatZ + 0.55 );
	anchors.footY = anchors.seat.y - 0.18;
	anchors.helmEye = new Vector3( 0, anchors.seat.y + 0.62, seatZ + 0.1 );

	// the spine fairing from the capsule back to the transom, under the cowl
	const fz0 = zA + 0.5, fz1 = pz0 + 0.5;
	const [ fair, fairCap ] = superLoft( ( u ) => ( { z: mix( fz0, fz1, u ), cx: 0, cy: yD + 0.02, a: mix( 0.42, 0.5, u ), b: mix( 0.22, 0.3, smooth( 0, 0.3, u ) ), n: 2.6, bottomFlat: 0.1 } ), { rows: 24, cols: 12, capStart: true } );
	healCentreline( fair );
	add( 'body', [ fair, mirrorX( fair ), fairCap, fairCap && mirrorX( fairCap ) ], PAINT( TINT.primary ) );

	// the horse-collar intake right behind the canopy and the turbine cowl tapering aft from it
	const I = P.intake;
	const zI = pz0 + 0.35, zC = zA + 1.15;
	const cowlFn = ( u ) => {

		const k = 1 - 0.45 * smooth( 0, 1, 1 - u );
		const bulge = 1 + 0.06 * Math.sin( Math.PI * smooth( 0.55, 1, u ) );
		return { z: mix( zC, zI, u ), cx: 0, cy: mix( yD + 0.3, I.y, smooth( 0, 1, u ) ), a: I.a * k * bulge, b: I.b * k * bulge, n: 2.3 };

	};

	const [ cowl ] = superLoft( cowlFn, { rows: 36, cols: 18 } );
	healCentreline( cowl );
	add( 'body', [ cowl, mirrorX( cowl ) ], PAINT( TINT.secondary ) );
	// the intake's lip, its dark throat and the compressor face deep inside
	const ci = cowlFn( 1 );
	add( 'body', ellipseRing( ci.a, ci.b, ci.cy, zI, 0.035 ), CARBON );
	const [ throat, throatCap ] = superLoft( ( u ) => ( { z: mix( zI - 0.45, zI - 0.005, u ), cx: 0, cy: ci.cy, a: ci.a * 0.97, b: ci.b * 0.97, n: 2.3 } ), { rows: 6, cols: 14, capStart: true } );
	add( 'body', [ throat, mirrorX( throat ), throatCap, throatCap && mirrorX( throatCap ) ], DARK );
	for ( let i = 0; i < 9; i ++ ) {

		const a = i / 9 * Math.PI * 2;
		add( 'body', box( 0.012, ci.b * 0.8, 0.04 ).applyMatrix4( mat4( Math.cos( a ) * ci.a * 0.3, ci.cy + Math.sin( a ) * ci.b * 0.3, zI - 0.42, 0, 0, a + 0.4 ) ), ALU );

	}

	add( 'body', cylinder( 0.1, 0.1, 0.06, 16 ).applyMatrix4( mat4( 0, ci.cy, zI - 0.4, Math.PI / 2 ) ), ALU );
	// the turbine's exhaust out of the cowl's tail, heat-stained, angled up
	const ce = cowlFn( 0 );
	add( 'body', cylinder( ce.a * 0.82, ce.a * 0.9, 0.42, 22, 1, true ).applyMatrix4( mat4( 0, ce.cy + 0.04, zC - 0.12, Math.PI / 2 - 0.22 ) ), SOOT );
	add( 'body', ellipseDisc( ce.a * 0.75, ce.a * 0.75, 0, 0, - 1 ).applyMatrix4( mat4( 0, ce.cy + 0.08, zC - 0.3, - 0.22 ) ), DARK );
	// NACA ducts on the cowl's flanks
	for ( const s of [ 1, - 1 ] ) {

		const c = cowlFn( 0.55 );
		add( 'body', extrudeProfile( [ [ 0.0, 0.0 ], [ 0.0, - 0.5 ], [ - 0.05, - 0.5 ], [ - 0.05, - 0.06 ] ], 0.16 ).map( ( g ) => g.applyMatrix4( mat4( s * ( c.a * 0.98 ), c.cy + 0.02, c.z + 0.3, 0, 0, s * Math.PI / 2 ) ) ), DARK );

	}

	// the tail: twin fins at the transom corners, the high wing across them, stays and wires
	const xf = P.transomHalf - P.fin.inset, yT = P.fin.top;
	for ( const s of [ 1, - 1 ] ) {

		add( 'body', extrudeProfile( [ [ yD - 0.02, zA + 1.7 ], [ yD - 0.02, zA + 0.04 ], [ yT, zA + 0.2 ], [ yT, zA + 0.95 ] ], 0.07 ).map( ( g ) => g.translate( s * xf, 0, 0 ) ), PAINT( TINT.primary ) );
		// a black leading-edge cap and a stay forward to the deck
		add( 'body', tube( [ [ s * xf, yD + 0.02, zA + 1.68 ], [ s * xf, yT - 0.02, zA + 0.97 ] ], 0.04, 8 ), CARBON );
		add( 'body', tube( [ [ s * xf, yT - 0.15, zA + 0.85 ], [ s * ( xf - 0.35 ), yD + 0.04, zA + 2.6 ] ], 0.022, 8 ), CARBON );
		// a guy wire from the wing to the cowl
		add( 'body', tube( [ [ s * 0.75, yT - 0.02, zA + 0.55 ], [ s * 0.12, yD + 0.5, zA + 2.1 ] ], 0.007, 5 ), { color: 0x202224, rough: 0.4, metal: 1 } );

	}

	endPlateWing( add, xf * 2 + 0.07, P.wing.chord, P.wing.th, yT + 0.05, zA + 0.55, P.wing.rake, PAINT( TINT.accent ), PAINT( TINT.primary ) );

	// a skid fin under the left sponson, cleats on the sponson decks, nav lights
	add( 'body', extrudeProfile( [ [ 0.05, spAft + 0.9 ], [ 0.05, spAft + 0.2 ], [ - 0.32, spAft + 0.1 ], [ - 0.3, spAft + 0.5 ] ], 0.03 ).map( ( g ) => g.translate( - xc + 0.25, 0, 0 ) ), { color: 0x9ea3a8, rough: 0.25, metal: 1, pattern: PAT.alu } );
	for ( const s of [ 1, - 1 ] ) cleat( add, s * xc, sp.sheerY( 0.9 ) + 0.05, spZ + sp.zAt( 0.9 ) );
	const nl0 = kit.buckets.get( 'body' ).length;
	navLights( add, sp, { t: 0.8, inset: 0, lift: 0.04, stern: false, xFn: ( t ) => xc + sp.sheerX( t ) - 0.06 } );
	for ( const g of kit.buckets.get( 'body' ).slice( nl0 ) ) g.translate( 0, 0, spZ );

	// the drive: the surface prop on its strut at the centre, the rudder off the right corner
	const drive = surfaceDrive( 0.25, 4, 0.62 );
	parts.drives = [
		{ kit: drive.kit, pivot: new Vector3( 0, 0.05, zA + 0.02 ), maxTurn: 0, prop: drive.prop },
		{ kit: rudder( 0.4, 0.46 ), pivot: new Vector3( - ( P.transomHalf - 0.35 ), 0.22, zA - 0.05 ), maxTurn: 0.35 },
	];
	anchors.nozzle = new Vector3( 0, - 0.02, zA - 0.65 );
	anchors.rooster = new Vector3( 0, 0.0, zA - 0.75 );
	anchors.bowSpray = sponsonSpray( sp, xc, spZ );
	const hull = hullOnlyGeo( spStrips, [ xc, - xc ] );
	hull.translate( 0, 0, spZ );
	return finish( kit, glass, parts, anchors, lines, null, def, {
		hull, crew: [ { pose: 'drive', anchors: {} } ],
		livery: { length: L, chineY: 0.08, sheerY: yD, numH: 0.3, numZ: spZ + 0.9, numY: 0.33 },
	} );

}

// ================================================================ top-fuel drag hydro

function buildFuelHydro( def, lines ) {

	const P = look( def );
	const { kit, add } = newKit();
	const glass = newKit();
	const parts = {}, anchors = {};
	const L = def.hull.L, B = def.hull.B;
	const zA = - L / 2, zB = L / 2;
	const yD = P.deckY;

	const sp = new CraftLines( P.sponson );
	sp.solveFlotation( def.mass * 0.32 );
	const xc = B / 2 - P.sponson.B / 2;
	const spZ = zB - sp.length / 2 - 0.15;
	let spStrips = null;
	for ( const s of [ 1, - 1 ] ) {

		spStrips = addHull( add, sp, { n: 70, rail: null, xOff: s * xc } ).strips;
		const deck = stations( 70 ).map( ( t ) => {

			const z = sp.zAt( t ), xs = sp.sheerX( t ), y = sp.sheerY( t );
			return [ [ xs, y, z ], [ xs * 0.9, y + 0.02, z ], [ 0, y + 0.04, z ] ];

		} );
		add( 'body', stripGeometry( deck, { heal: true } ).map( ( g ) => g.translate( s * xc, 0, 0 ) ), DECK );

	}

	for ( const g of kit.buckets.get( 'body' ) ) g.translate( 0, 0, spZ );
	const spAft = spZ + sp.zAft;
	const spInner = ( z ) => xc - sp.sheerX( sp.tAtSheerZ( z - spZ ) ) * 0.95;

	// the needle body: a narrow flat-bottomed afterplane that widens into the deck between the sponsons
	const zW = zB - 0.35;
	const sections = [];
	for ( let i = 0; i <= 60; i ++ ) {

		const z = mix( zA, zW, i / 60 );
		const f = smooth( spAft - 0.3, spAft + 0.6, z );
		const nose = smooth( zW - 0.6, zW, z );
		const w = mix( P.bodyHalf, spInner( Math.min( z, spZ + sp.zBow - 0.01 ) ), f );
		const yb = mix( 0.1, 0.36, f ), yTop = mix( yD, yD - 0.08, nose ), yLo = mix( yb, yD - 0.12, nose );
		const pts = [
			[ 0, yLo ], [ mix( P.bodyHalf * 0.6, w * 0.5, f ), yLo ], [ mix( P.bodyHalf * 0.9, w * 0.8, f ), mix( yLo + 0.02, yLo, f ) ],
			[ w, mix( yLo + 0.12, yLo + 0.02, f ) ],
			[ w, yTop - 0.05 ], [ w - 0.03, yTop ], [ w * 0.6, yTop + 0.03 ], [ 0, yTop + 0.04 ],
		];
		sections.push( { z, pts } );

	}

	loftBands( add, sections, [ [ 0, 3, BOTTOM ], [ 3, 5, HULL ], [ 5, 7, DECK ] ] );
	capSection( add, sections[ 0 ], - 1, BOTTOM );

	// the capsule: an enclosed carbon-and-paint pod forward, a black canopy over its front half
	const C = P.capsule;
	const cz1 = zB - 0.2, cz0 = cz1 - C.len;
	const capFn = ( u ) => {

		const k = Math.max( 0.05, Math.pow( Math.sin( Math.min( 1, ( 1 - u ) / 0.6 ) * Math.PI / 2 ), 0.8 ) ) * ( 0.75 + 0.25 * smooth( 0, 0.25, u ) );
		return { z: mix( cz0, cz1, u ), cx: 0, cy: mix( yD + 0.16, yD - 0.02, u ), a: C.halfW * k, b: C.height * Math.sqrt( k ), n: 2.4 };

	};

	const [ capG, capC ] = superLoft( capFn, { rows: 36, cols: 16, capStart: true } );
	healCentreline( capG );
	const g0 = mix( cz0, cz1, 0.35 ), g1 = mix( cz0, cz1, 0.72 );
	const isGlass = ( x, y, z ) => z > g0 && z < g1 && y > capFn( ( z - cz0 ) / C.len ).cy + 0.1;
	for ( const g of [ capG, mirrorX( capG ) ] ) {

		add( 'body', keepTris( g, ( x, y, z ) => ! isGlass( x, y, z ) ), PAINT( TINT.primary ) );
		add( 'body', keepTris( g, isGlass ), { color: 0x050607, rough: 0.05, metal: 0.6, pattern: PAT.visor } );

	}

	if ( capC ) add( 'body', [ capC, mirrorX( capC ) ], PAINT( TINT.primary ) );
	const seatZ = mix( cz0, cz1, 0.35 );
	anchors.seat = new Vector3( 0, capFn( 0.35 ).cy - 0.46, seatZ );
	anchors.wheel = new Vector3( 0, anchors.seat.y + 0.3, seatZ + 0.5 );
	anchors.footY = anchors.seat.y - 0.1;
	anchors.helmEye = new Vector3( 0, anchors.seat.y + 0.6, seatZ + 0.12 );
	// (the driver is shut in the capsule: hide them behind the black canopy)
	add( 'body', tube( [ [ 0, capFn( 0.3 ).cy + capFn( 0.3 ).b, mix( cz0, cz1, 0.3 ) ], [ 0, capFn( 0.75 ).cy + capFn( 0.75 ).b, mix( cz0, cz1, 0.75 ) ] ], 0.014, 6 ), CARBON );

	// the motor: the blown fuel hemi in the open behind the capsule, sixteen zoomies, an oil tank
	const ez = lines.zAt( P.engine.t ), ey = yD - 0.02;
	v8( add, 0, ey, ez, { blower: true, len: P.engine.len, block: { color: 0x15171a, rough: 0.3, pattern: PAT.cowl } } );
	zoomies( add, 0, ey, ez, P.engine.len );
	for ( const s of [ 1, - 1 ] ) for ( let i = 0; i < 4; i ++ ) {

		const zz = ez - P.engine.len * 0.36 + i * P.engine.len * 0.24 + 0.1;
		add( 'body', tube( [ [ s * 0.3, ey + 0.3, zz ], [ s * 0.46, ey + 0.26, zz - 0.04 ], [ s * 0.6, ey + 0.1, zz - 0.3 ] ], 0.03, 8, { capStart: true } ), PAINT( TINT.accent ) );

	}

	add( 'body', cylinder( 0.11, 0.11, 0.5, 16 ).applyMatrix4( mat4( 0.4, yD + 0.2, ez + P.engine.len / 2 + 0.25, Math.PI / 2 ) ), ALU );
	// the engine bay's rails and a firewall behind the capsule
	add( 'body', roundedBox( 0.9, 0.5, 0.05, 0.02, 2 ).applyMatrix4( mat4( 0, yD + 0.22, cz0 - 0.02 ) ), CARBON );
	for ( const s of [ 1, - 1 ] ) add( 'body', roundedBox( 0.05, 0.08, P.engine.len + 0.8, 0.02, 2 ).applyMatrix4( mat4( s * 0.42, yD + 0.04, ez ) ), ALU );

	// the wing on struts over the stern, braced forward, end plates
	const W = P.wing;
	for ( const s of [ 1, - 1 ] ) {

		add( 'body', tube( [ [ s * 0.32, yD + 0.02, zA + 0.35 ], [ s * 0.5, W.y - 0.05, zA + 0.05 ] ], 0.03, 8 ), CARBON );
		add( 'body', tube( [ [ s * 0.5, W.y - 0.2, zA + 0.15 ], [ s * 0.42, yD + 0.05, zA + 1.6 ] ], 0.02, 8 ), CARBON );

	}

	endPlateWing( add, W.span, W.chord, W.th, W.y, zA + 0.1, W.rake, CARBON, PAINT( TINT.accent ) );

	const nl0 = kit.buckets.get( 'body' ).length;
	navLights( add, sp, { t: 0.82, inset: 0, lift: 0.03, stern: false, xFn: ( t ) => xc + sp.sheerX( t ) - 0.05 } );
	for ( const g of kit.buckets.get( 'body' ).slice( nl0 ) ) g.translate( 0, 0, spZ );

	const drive = surfaceDrive( 0.22, 4, 0.5 );
	parts.drives = [
		{ kit: drive.kit, pivot: new Vector3( 0, 0.04, zA + 0.02 ), maxTurn: 0, prop: drive.prop },
		{ kit: rudder( 0.34, 0.4 ), pivot: new Vector3( - 0.3, 0.16, zA - 0.05 ), maxTurn: 0.3 },
	];
	anchors.nozzle = new Vector3( 0, - 0.02, zA - 0.55 );
	anchors.rooster = new Vector3( 0, 0.0, zA - 0.65 );
	anchors.bowSpray = sponsonSpray( sp, xc, spZ );
	const hull = hullOnlyGeo( spStrips, [ xc, - xc ] );
	hull.translate( 0, 0, spZ );
	return finish( kit, glass, parts, anchors, lines, null, def, {
		hull, crew: [ { pose: 'drive', anchors: {} } ],
		livery: { length: L, chineY: 0.08, sheerY: yD, numH: 0.26, numZ: spZ + 0.5, numY: 0.3 },
	} );

}

// ================================================================ 60 ft offshore hyper cat

function buildMegacat( def, lines ) {

	const P = look( def );
	const { kit, add } = newKit();
	const glass = newKit();
	const parts = {}, anchors = {};
	const p = def.hull;
	const sw = p.B / 2 - p.tunnel, xc = p.tunnel + sw / 2;
	const sp = new CraftLines( { ...p, B: sw, tunnel: 0, pad: 0, transomFrac: 0.95, tMax: 0.5, bowPow: 1.3, bowRound: 1.0, chineFrac0: 0.72, chineFrac1: 0.5, strakes: 3 } );
	sp.solveFlotation( def.mass / 2 );
	let stripsAll = null;
	for ( const s of [ 1, - 1 ] ) stripsAll = addHull( add, sp, { n: 120, rail: null, xOff: s * xc } ).strips;

	// the deck over both sponsons and the tunnel: the bows split forward, the tub sunk in amidships
	const T = stations( 120 );
	const [ k0, k1 ] = P.cockpit, cw = 0.86;
	const floorOff = - 0.42;
	const deck = [], roof = [];
	for ( const t of T ) {

		const z = sp.zAt( t );
		const xo = xc + sp.sheerX( t ), xi = xc - sp.sheerX( t );
		const ys = sp.sheerY( t ) + 0.02;
		const split = smooth( 0.85, 0.93, t );
		const crown = 0.22 * ( 1 - split ) * smooth( 0.0, 0.05, t );
		const k = smooth( k0, k0 + 0.012, t ) * ( 1 - smooth( k1 - 0.012, k1, t ) );
		const row = [];
		const N = 36;
		for ( let i = 0; i <= N; i ++ ) {

			const u = i / N;
			const x = mix( xo, 0, Math.pow( u, 0.85 ) );
			const overTunnel = smooth( xi + 0.05, xi - 0.1, x );
			let y = ys + crown * Math.sin( Math.min( 1, u * 1.2 ) * Math.PI / 2 );
			y = mix( y, sp.sheerY( t ) - 0.38, overTunnel * split );
			y = mix( y, sp.sheerY( t ) + floorOff, k * smooth( cw + 0.06, cw - 0.02, x ) );
			row.push( [ Math.max( 0, x ), y, z ] );

		}

		row[ N ][ 0 ] = 0;
		deck.push( row );
		const ry = sp.sheerY( t ) - 0.46;
		roof.push( [ [ xi, ry, z ], [ xi * 0.5, ry + 0.05, z ], [ 0, ry + 0.07, z ] ] );

	}

	add( 'body', stripGeometry( deck, { heal: true } ), DECK );
	add( 'body', stripGeometry( roof ), { color: 0x16171a, rough: 0.5 } );
	add( 'body', stripGeometry( T.map( ( t ) => {

		const z = sp.zAt( t ), xi = xc - sp.sheerX( t ) * 0.98;
		return [ [ xi, sp.sheerY( t ), z ], [ xi, sp.sheerY( t ) - 0.38, z ] ];

	} ) ), HULL );
	add( 'body', box( p.B - 0.1, 0.46, 0.04 ).applyMatrix4( mat4( 0, sp.sheerY( 0 ) - 0.19, sp.zAft + 0.02 ) ), BOTTOM );

	// the tub: carpet-dark sole, six buckets in three rows, the dash
	const cz0 = sp.zAt( k0 ), cz1 = sp.zAt( k1 );
	const floorY = sp.sheerY( 0.5 ) + floorOff;
	add( 'body', box( cw * 2, 0.012, cz1 - cz0 ).applyMatrix4( mat4( 0, floorY + 0.006, ( cz0 + cz1 ) / 2 ) ), { color: 0x2c2e31, rough: 0.85, pattern: PAT.nonskid } );
	const rows = [ mix( cz0, cz1, 0.7 ), mix( cz0, cz1, 0.45 ), mix( cz0, cz1, 0.2 ) ];
	for ( const z of rows ) for ( const x of [ 0.4, - 0.4 ] ) bucketSeat( add, x, floorY - 0.2, z, { w: 0.52, tint: TINT.secondary } );
	dash( add, anchors, 0, floorY + 0.52, cz1 - 0.15, cw * 1.8, { wheelX: 0.4, levers: 2, screens: 3 } );
	anchors.seat = new Vector3( 0.4, floorY + 0.29, rows[ 0 ] + 0.02 );
	anchors.footY = floorY;
	anchors.helmEye = new Vector3( 0.4, floorY + 1.14, rows[ 0 ] + 0.12 );

	// the canopy: a long glass bubble, a carbon frame round its foot and three hoops
	const cy = sp.sheerY( 0.5 ) + 0.03;
	const canopyFn = ( u ) => {

		const k = Math.sin( Math.min( 1, u / 0.28 ) * Math.PI / 2 ) * ( 1 - 0.82 * smooth( 0.55, 1, u ) );
		return { z: mix( cz0 - 0.25, cz1 + 0.8, u ), cx: 0, cy, a: 0.28 + 0.74 * k, b: 0.05 + 0.74 * k, n: 2.6 };

	};

	const [ can ] = superLoft( canopyFn, { rows: 40, cols: 20, th0: 0, th1: Math.PI / 2 } );
	healCentreline( can );
	glass.add( 'g', [ can, mirrorX( can ) ], {} );
	const ring = [];
	for ( let i = 0; i <= 40; i ++ ) {

		const c = canopyFn( i / 40 );
		ring.push( [ c.a, cy + 0.01, c.z ] );

	}

	add( 'body', tube( ring, 0.032, 6 ), CARBON );
	add( 'body', tube( ring.map( ( [ x, y, z ] ) => [ - x, y, z ] ), 0.032, 6 ), CARBON );
	for ( const u of [ 0.3, 0.5, 0.68 ] ) {

		const c = canopyFn( u ), pts = [];
		for ( let j = 0; j <= 18; j ++ ) {

			const th = Math.PI * j / 18;
			pts.push( [ Math.cos( th ) * c.a * 1.01, cy + Math.sin( th ) * c.b * 1.01, c.z ] );

		}

		add( 'body', tube( pts, 0.017, 6 ), CARBON );

	}

	// the engine bays aft: a dark bay floor, the blown engine half sunk into it, the glass bubble hatch
	// over it in a painted frame, a NACA duct each side
	const bub = P.bubble;
	const hz = sp.zAt( 0.2 ), hl = p.L * bub.len;
	const deckY = sp.sheerY( 0.2 ) + 0.235;
	for ( const s of [ 1, - 1 ] ) {

		const x = s * P.engineX;
		add( 'body', roundedBox( bub.a * 2 + 0.06, 0.02, hl + 0.1, 0.01, 1 ).applyMatrix4( mat4( x, deckY + 0.012, hz ) ), DARK );
		v8( add, x, deckY - 0.5, hz + 0.1, { blower: true, len: Math.min( 1.7, hl * 0.55 ), block: { color: 0x0d1830, rough: 0.25, pattern: PAT.cowl } } );
		const bubFn = ( u ) => {

			// long and low: full width most of its length, rounding down at the ends, lowest aft
			const k = Math.pow( Math.sin( Math.PI * u ), 0.22 );
			return { z: hz - hl / 2 + hl * u, cx: x, cy: deckY, a: bub.a * k + 0.01, b: bub.b * k * mix( 0.75, 1, smooth( 0, 0.6, u ) ) + 0.01, n: 3.2 };

		};

		const [ bg ] = superLoft( bubFn, { rows: 30, cols: 16, half: false } );
		glass.add( 'g', bg, {} );
		const rim = [];
		for ( let i = 0; i <= 30; i ++ ) {

			const c = bubFn( i / 30 );
			rim.push( [ x + c.a + 0.02, deckY + 0.02, c.z ] );

		}

		for ( let i = 30; i >= 0; i -- ) {

			const c = bubFn( i / 30 );
			rim.push( [ x - c.a - 0.02, deckY + 0.02, c.z ] );

		}

		add( 'body', tube( rim, 0.05, 8 ), PAINT( TINT.secondary ) );
		add( 'body', extrudeProfile( [ [ 0.0, 0.0 ], [ 0.0, - 0.7 ], [ - 0.07, - 0.7 ], [ - 0.07, - 0.06 ] ], 0.26 ).map( ( g ) => g.translate( s * ( P.engineX + bub.a + 0.3 ), deckY - 0.12, hz + hl * 0.3 ) ), DARK );

	}

	add( 'body', roundedBox( 0.32, 0.12, hl + 0.6, 0.05, 2 ).applyMatrix4( mat4( 0, deckY - 0.12, hz ) ), CARBON );
	// louvred vents high on the sponsons, cleats, underwater lights in the transom, nav lights
	sideVents( add, { zAt: ( t ) => sp.zAt( t ), sheerX: ( t ) => xc + sp.sheerX( t ), sheerY: ( t ) => sp.sheerY( t ) }, 0.3, 6 );
	for ( const s of [ 1, - 1 ] ) {

		cleat( add, s * xc, sp.sheerY( 0.9 ) + 0.03, sp.zAt( 0.9 ) );
		cleat( add, s * ( xc + 0.3 ), sp.sheerY( 0.05 ) + 0.03, sp.zAt( 0.05 ) );
		for ( const dx of [ - 0.35, 0.35 ] ) add( 'body', cylinder( 0.06, 0.06, 0.03, 16 ).applyMatrix4( mat4( s * xc + dx, sp.keelY( 0 ) + 0.18, sp.zAft - 0.01, Math.PI / 2 ) ), { color: 0x3060ff, rough: 0.1, pattern: PAT.lamp } );

	}

	navLights( add, sp, { t: 0.8, inset: 0, lift: 0.02, stern: false, xFn: ( t ) => xc + sp.sheerX( t ) - 0.06 } );

	parts.drives = [];
	for ( const s of [ 1, - 1 ] ) {

		const d = surfaceDrive( 0.32, 5, 0.9 );
		d.kit.add( 'p', box( 0.03, 0.6, 0.42 ).applyMatrix4( mat4( 0, - 0.27, - 1.2 ) ), { color: 0x9ea3a8, rough: 0.25, metal: 1, pattern: PAT.alu } );
		parts.drives.push( { kit: d.kit, pivot: new Vector3( s * xc, sp.keelY( 0 ) + 0.24, sp.zAft - 0.02 ), maxTurn: 0.28, prop: d.prop } );

	}

	anchors.nozzle = new Vector3( 0, sp.keelY( 0 ) + 0.1, sp.zAft - 0.95 );
	anchors.rooster = anchors.nozzle.clone();
	anchors.roosters = [ xc, - xc ].map( ( x ) => new Vector3( x, sp.keelY( 0 ) + 0.18, sp.zAft - 1.0 ) );
	anchors.bowSpray = sponsonSpray( sp, xc, 0 );
	const hull = hullOnlyGeo( stripsAll, [ xc, - xc ] );
	return finish( kit, glass, parts, anchors, sp, null, def, { hull, numT: 0.68, numH: 0.46, crew: [
		{ pose: 'drive', anchors: {} },
		{ pose: 'drive', anchors: { seat: new Vector3( - 0.4, floorY + 0.29, rows[ 0 ] + 0.02 ), wheel: new Vector3( - 0.4, floorY + 0.64, cz1 - 0.5 ) } },
	] } );

}

void sphere; void gridSurface;

export const HYPER_BUILDS = { turbine: buildTurbine, fuelhydro: buildFuelHydro, megacat: buildMegacat };
