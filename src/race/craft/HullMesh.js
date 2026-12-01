import { gridSurface, mirrorX, capPolygon, healCentreline } from './Loft.js';

// Lofts a CraftLines hull into geometry: the bottom (keel to chine, with the strakes), the chine lip,
// the topsides (chine to sheer) and the rub rail, as separate strips so the creases stay crisp and each
// strip can take its own paint. The deck above the sheer is the craft type's own (deckProfile).
//
// Every strip has the same number of points at every station, so the stations loft into a grid; the
// bow (t = 1) closes to the stem line, the transom is capped.

const smooth = ( a, b, x ) => {

	const t = Math.max( 0, Math.min( 1, ( x - a ) / ( b - a ) ) );
	return t * t * ( 3 - 2 * t );

};

// stations: denser toward the bow, where the plan shape and the forefoot change fastest
export function stations( n ) {

	const out = [];
	for ( let i = 0; i <= n; i ++ ) out.push( 1 - Math.pow( 1 - i / n, 1.25 ) );
	return out;

}

// plan-view outward normal of the sheer at t (x, z), for offsets that follow the bow round
export function planNormal( lines, t, out = [ 0, 0 ] ) {

	const e = 0.002;
	const t0 = Math.max( 0, t - e ), t1 = Math.min( 1, t + e );
	const dx = lines.sheerX( t1 ) - lines.sheerX( t0 ), dz = lines.zAt( t1 ) - lines.zAt( t0 );
	const l = Math.hypot( dx, dz ) || 1;
	out[ 0 ] = dz / l; out[ 1 ] = - dx / l;
	return out;

}

// Build the hull strips. Returns { strips: { bottom, lip, topsides, rail }, transomRing } as arrays of
// rows (rows[i][j] = [ x, y, z ], boat frame) for the x >= 0 half.
// rail: { out, up } rub rail size (m), or null for none.
export function hullRows( lines, { n = 64, nBottom = 10, nTop = 8, rail = { out: 0.025, up: 0.055 } } = {} ) {

	const T = stations( n );
	const strips = { bottom: [], lip: [], topsides: [], rail: [] };
	const nrm = [ 0, 0 ];
	for ( const t of T ) {

		const s = lines.section( t, nBottom, nTop );
		const z = lines.zAt( t );
		const y0 = lines.yOff;
		const row = ( pts ) => pts.map( ( [ x, y ] ) => [ x, y + y0, z ] );
		strips.bottom.push( row( s.bottom ) );
		strips.lip.push( row( s.lip ) );
		strips.topsides.push( row( s.topsides ) );
		if ( rail ) {

			const xs = lines.sheerX( t ), ys = lines.sheerY( t );
			planNormal( lines, t, nrm );
			const o = rail.out * ( 0.4 + 0.6 * ( 1 - smooth( 0.97, 1, t ) ) ), u = rail.up;
			const P = ( k, dy ) => [ xs + nrm[ 0 ] * o * k, ys + dy, z + nrm[ 1 ] * o * k ];
			strips.rail.push( [ P( 0, - 0.005 ), P( 0.8, 0.0 ), P( 1, u * 0.35 ), P( 1, u * 0.7 ), P( 0.6, u ), P( - 0.15, u + 0.004 ) ] );

		}

	}

	return { strips, T };

}

// the half-surface geometries of a set of strips (and their mirror images)
export function stripGeometry( rows, { heal = false } = {} ) {

	// rows run stern -> bow, columns keel -> sheer -> deck -> centreline: flipped, that faces outward
	const g = gridSurface( rows, { flip: true } );
	if ( heal ) healCentreline( g );
	return [ g, mirrorX( g ) ];

}

// the transom: the closed outline of the hull's aft section (bottom, lip, topsides, rail, deck edge)
export function transomCap( outlineHalf ) {

	// mirror the half outline (x >= 0, from the keel up and inboard) into a closed ring
	const right = outlineHalf;
	const left = outlineHalf.slice().reverse().map( ( [ x, y, z ] ) => [ - x, y, z ] );
	const ring = [ ...right, ...left ];
	return capPolygon( ring, [ 0, 0, - 1 ] );

}
