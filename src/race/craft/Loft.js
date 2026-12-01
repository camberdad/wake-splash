import { BufferGeometry, Float32BufferAttribute, Vector3, ShapeUtils } from '../../engine/index.js';

// Geometry helpers for the procedural race craft. Everything here returns plain BufferGeometry with
// position / normal / uv; GeoKit.prepare() then adds the colour + aux (roughness, metalness, pattern)
// attributes of the shared craft material.

// A grid of points (rows = sections, cols = points across each section) as a smooth surface.
// rows[i][j] = [ x, y, z ]. closed: the columns wrap. flip: reverse the winding.
export function gridSurface( rows, { closed = false, flip = false, uScale = 1, vScale = 1 } = {} ) {

	const nr = rows.length, nc = rows[ 0 ].length;
	const pos = new Float32Array( nr * nc * 3 ), uv = new Float32Array( nr * nc * 2 );
	// uv: u = arc length across (m), v = distance along (m)
	const along = new Float32Array( nc );
	for ( let i = 0; i < nr; i ++ ) {

		let across = 0;
		for ( let j = 0; j < nc; j ++ ) {

			const p = rows[ i ][ j ];
			if ( j > 0 ) {

				const q = rows[ i ][ j - 1 ];
				across += Math.hypot( p[ 0 ] - q[ 0 ], p[ 1 ] - q[ 1 ], p[ 2 ] - q[ 2 ] );

			}

			if ( i > 0 ) {

				const q = rows[ i - 1 ][ j ];
				along[ j ] += Math.hypot( p[ 0 ] - q[ 0 ], p[ 1 ] - q[ 1 ], p[ 2 ] - q[ 2 ] );

			}

			const k = i * nc + j;
			pos[ k * 3 ] = p[ 0 ]; pos[ k * 3 + 1 ] = p[ 1 ]; pos[ k * 3 + 2 ] = p[ 2 ];
			uv[ k * 2 ] = across * uScale; uv[ k * 2 + 1 ] = along[ j ] * vScale;

		}

	}

	const idx = [];
	const cols = closed ? nc : nc - 1;
	for ( let i = 0; i < nr - 1; i ++ ) for ( let j = 0; j < cols; j ++ ) {

		const j1 = ( j + 1 ) % nc;
		const a = i * nc + j, b = i * nc + j1, c = ( i + 1 ) * nc + j, d = ( i + 1 ) * nc + j1;
		if ( flip ) idx.push( a, b, c, b, d, c );
		else idx.push( a, c, b, b, c, d );

	}

	const g = new BufferGeometry();
	g.setAttribute( 'position', new Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'uv', new Float32BufferAttribute( uv, 2 ) );
	g.setIndex( idx );
	g.computeVertexNormals();
	return g;

}

// Mirror a geometry across x = 0 (winding flipped so it stays outward facing)
export function mirrorX( geo ) {

	const g = geo.clone();
	const p = g.attributes.position.array;
	for ( let i = 0; i < p.length; i += 3 ) p[ i ] = - p[ i ];
	if ( g.attributes.normal ) {

		const n = g.attributes.normal.array;
		for ( let i = 0; i < n.length; i += 3 ) n[ i ] = - n[ i ];

	}

	const idx = g.index.array;
	for ( let t = 0; t < idx.length; t += 3 ) {

		const b = idx[ t + 1 ];
		idx[ t + 1 ] = idx[ t + 2 ];
		idx[ t + 2 ] = b;

	}

	return g;

}

// Vertices on the centreline (x ~ 0) of a half surface get a normal in the centre plane, so the two
// mirrored halves meet without a crease (a hood top, a seat top). Not for the keel, which is a crease.
export function healCentreline( geo, eps = 1e-4 ) {

	const p = geo.attributes.position.array, n = geo.attributes.normal.array;
	for ( let i = 0; i < p.length; i += 3 ) {

		if ( Math.abs( p[ i ] ) > eps ) continue;
		n[ i ] = 0;
		const l = Math.hypot( n[ i + 1 ], n[ i + 2 ] ) || 1;
		n[ i + 1 ] /= l; n[ i + 2 ] /= l;

	}

	return geo;

}

// A half surface (x >= 0) and its mirror image, healed along the centreline where asked
export function symmetric( half, { heal = false } = {} ) {

	if ( heal ) healCentreline( half );
	return [ half, mirrorX( half ) ];

}

// A flat cap from a closed outline in a plane: pts = [ [ x, y, z ], ... ] (any winding), facing `normal`
export function capPolygon( pts, normal ) {

	const n = new Vector3( ...normal ).normalize();
	// a 2D frame in the plane
	const ref = Math.abs( n.y ) < 0.9 ? new Vector3( 0, 1, 0 ) : new Vector3( 1, 0, 0 );
	const u = new Vector3().crossVectors( ref, n ).normalize();
	const v = new Vector3().crossVectors( n, u );
	const p2 = pts.map( ( p ) => ( { x: p[ 0 ] * u.x + p[ 1 ] * u.y + p[ 2 ] * u.z, y: p[ 0 ] * v.x + p[ 1 ] * v.y + p[ 2 ] * v.z } ) );
	// drop repeated points
	const keep = [];
	for ( let i = 0; i < p2.length; i ++ ) {

		const a = p2[ i ], b = p2[ ( i + 1 ) % p2.length ];
		if ( Math.hypot( a.x - b.x, a.y - b.y ) > 1e-5 ) keep.push( i );

	}

	const contour = keep.map( ( i ) => p2[ i ] );
	if ( contour.length < 3 ) return null;
	let tris = ShapeUtils.triangulateShape( contour, [] );
	const pos = new Float32Array( keep.length * 3 ), nor = new Float32Array( keep.length * 3 ), uv = new Float32Array( keep.length * 2 );
	keep.forEach( ( i, k ) => {

		pos.set( pts[ i ], k * 3 );
		nor[ k * 3 ] = n.x; nor[ k * 3 + 1 ] = n.y; nor[ k * 3 + 2 ] = n.z;
		uv[ k * 2 ] = p2[ i ].x; uv[ k * 2 + 1 ] = p2[ i ].y;

	} );
	const idx = [];
	for ( const t of tris ) {

		// face the given normal
		const [ a, b, c ] = t;
		const A = pts[ keep[ a ] ], B = pts[ keep[ b ] ], C = pts[ keep[ c ] ];
		const e1 = [ B[ 0 ] - A[ 0 ], B[ 1 ] - A[ 1 ], B[ 2 ] - A[ 2 ] ], e2 = [ C[ 0 ] - A[ 0 ], C[ 1 ] - A[ 1 ], C[ 2 ] - A[ 2 ] ];
		const f = [ e1[ 1 ] * e2[ 2 ] - e1[ 2 ] * e2[ 1 ], e1[ 2 ] * e2[ 0 ] - e1[ 0 ] * e2[ 2 ], e1[ 0 ] * e2[ 1 ] - e1[ 1 ] * e2[ 0 ] ];
		if ( f[ 0 ] * n.x + f[ 1 ] * n.y + f[ 2 ] * n.z < 0 ) idx.push( a, c, b );
		else idx.push( a, b, c );

	}

	const g = new BufferGeometry();
	g.setAttribute( 'position', new Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'normal', new Float32BufferAttribute( nor, 3 ) );
	g.setAttribute( 'uv', new Float32BufferAttribute( uv, 2 ) );
	g.setIndex( idx );
	return g;

}

// ---------------------------------------------------------------- superellipse lofts

// A point on a superellipse of half-width a, half-height b, exponent n (2 = ellipse, big = box),
// angle th from +x counter-clockwise (in the x-y plane)
export function superPoint( a, b, n, th ) {

	const c = Math.cos( th ), s = Math.sin( th );
	const e = 2 / n;
	return [ a * Math.sign( c ) * Math.pow( Math.abs( c ), e ), b * Math.sign( s ) * Math.pow( Math.abs( s ), e ) ];

}

// A body of superellipse sections along z: fn( t ) -> { z, cx, cy, a, b, n, [bottomFlat] } for t in 0..1.
// half: only the x >= 0 half (th from -pi/2 to pi/2), to be mirrored. Returns the half / whole surface.
export function superLoft( fn, { rows = 24, cols = 24, half = true, capStart = false, capEnd = false, th0 = - Math.PI / 2, th1 = Math.PI / 2 } = {} ) {

	const R = [];
	for ( let i = 0; i <= rows; i ++ ) {

		const t = i / rows;
		const s = fn( t );
		const row = [];
		const a0 = half ? th0 : 0, a1 = half ? th1 : Math.PI * 2;
		const nc = half ? cols : cols;
		for ( let j = 0; j <= nc; j ++ ) {

			// th from bottom ( -pi/2 ) to top ( +pi/2 ) on the +x side
			const th = half ? a0 + ( a1 - a0 ) * j / nc : - Math.PI / 2 + Math.PI * 2 * j / nc;
			let [ x, y ] = superPoint( Math.max( s.a, 1e-5 ), Math.max( s.b, 1e-5 ), s.n || 2.5, th );
			if ( s.bottomFlat !== undefined && y < - s.b * s.bottomFlat ) y = - s.b * s.bottomFlat;
			if ( s.topFlat !== undefined && y > s.b * s.topFlat ) y = s.b * s.topFlat;
			row.push( [ ( s.cx || 0 ) + x, s.cy + y, s.z ] );

		}

		R.push( row );

	}

	const g = gridSurface( R, { flip: true } );
	const parts = [ g ];
	if ( capStart ) {

		const c = capPolygon( closeHalf( R[ 0 ], half ), [ 0, 0, - 1 ] );
		if ( c ) parts.push( c );

	}

	if ( capEnd ) {

		const c = capPolygon( closeHalf( R[ R.length - 1 ], half ), [ 0, 0, 1 ] );
		if ( c ) parts.push( c );

	}

	return parts;

}

function closeHalf( row, half ) {

	if ( ! half ) return row.slice( 0, - 1 );
	// the half outline closed along x = 0
	return [ ...row, [ 0, row[ row.length - 1 ][ 1 ], row[ 0 ][ 2 ] ], [ 0, row[ 0 ][ 1 ], row[ 0 ][ 2 ] ] ];

}

// A tube along a polyline of points with radius r (or r(t)), sides segments
export function tube( pts, r, sides = 10, { capStart = false, capEnd = false } = {} ) {

	const P = pts.map( ( p ) => new Vector3( ...p ) );
	const rows = [];
	let prevN = null;
	for ( let i = 0; i < P.length; i ++ ) {

		const t = new Vector3();
		if ( i === 0 ) t.subVectors( P[ 1 ], P[ 0 ] );
		else if ( i === P.length - 1 ) t.subVectors( P[ i ], P[ i - 1 ] );
		else t.subVectors( P[ i + 1 ], P[ i - 1 ] );
		t.normalize();
		// parallel transport of the frame
		let n;
		if ( ! prevN ) {

			const ref = Math.abs( t.y ) < 0.9 ? new Vector3( 0, 1, 0 ) : new Vector3( 1, 0, 0 );
			n = new Vector3().crossVectors( t, ref ).normalize();

		} else {

			n = prevN.clone().sub( t.clone().multiplyScalar( prevN.dot( t ) ) ).normalize();

		}

		prevN = n;
		const b = new Vector3().crossVectors( t, n );
		const rr = typeof r === 'function' ? r( i / ( P.length - 1 ) ) : r;
		const row = [];
		for ( let j = 0; j <= sides; j ++ ) {

			const a = j / sides * Math.PI * 2;
			const d = n.clone().multiplyScalar( Math.cos( a ) * rr ).addScaledVector( b, Math.sin( a ) * rr );
			row.push( [ P[ i ].x + d.x, P[ i ].y + d.y, P[ i ].z + d.z ] );

		}

		rows.push( row );

	}

	const parts = [ gridSurface( rows, { flip: true } ) ];
	if ( capStart ) {

		const t = new Vector3().subVectors( P[ 0 ], P[ 1 ] ).normalize();
		const c = capPolygon( rows[ 0 ].slice( 0, - 1 ), [ t.x, t.y, t.z ] );
		if ( c ) parts.push( c );

	}

	if ( capEnd ) {

		const t = new Vector3().subVectors( P[ P.length - 1 ], P[ P.length - 2 ] ).normalize();
		const c = capPolygon( rows[ rows.length - 1 ].slice( 0, - 1 ), [ t.x, t.y, t.z ] );
		if ( c ) parts.push( c );

	}

	return parts;

}

// Sample a Catmull-Rom curve through control points (open), n points
export function catmull( ctrl, n ) {

	const out = [];
	const m = ctrl.length;
	for ( let i = 0; i < n; i ++ ) {

		const f = i / ( n - 1 ) * ( m - 1 );
		const k = Math.min( m - 2, Math.floor( f ) ), t = f - k;
		const p0 = ctrl[ Math.max( 0, k - 1 ) ], p1 = ctrl[ k ], p2 = ctrl[ k + 1 ], p3 = ctrl[ Math.min( m - 1, k + 2 ) ];
		const t2 = t * t, t3 = t2 * t;
		const q = [];
		for ( let c = 0; c < p1.length; c ++ ) q.push( 0.5 * ( 2 * p1[ c ] + ( - p0[ c ] + p2[ c ] ) * t + ( 2 * p0[ c ] - 5 * p1[ c ] + 4 * p2[ c ] - p3[ c ] ) * t2 + ( - p0[ c ] + 3 * p1[ c ] - 3 * p2[ c ] + p3[ c ] ) * t3 ) );
		out.push( q );

	}

	return out;

}

// A profile (list of [ y, z ] side-view points, closed) extruded in x between -w/2 .. w/2 with
// rounded edges: for fins, wings, plates. Returns parts.
export function extrudeProfile( profile, w ) {

	// the two flat sides + the rim (wound outward whichever way the profile runs)
	const left = capPolygon( profile.map( ( [ y, z ] ) => [ - w / 2, y, z ] ), [ - 1, 0, 0 ] );
	const right = capPolygon( profile.map( ( [ y, z ] ) => [ w / 2, y, z ] ), [ 1, 0, 0 ] );
	let area = 0;
	for ( let i = 0; i < profile.length; i ++ ) {

		const [ y0, z0 ] = profile[ i ], [ y1, z1 ] = profile[ ( i + 1 ) % profile.length ];
		area += z0 * y1 - z1 * y0;

	}

	const rim = [];
	for ( const x of [ - w / 2, w / 2 ] ) rim.push( profile.concat( [ profile[ 0 ] ] ).map( ( [ y, z ] ) => [ x, y, z ] ) );
	const g = gridSurface( rim, { flip: area < 0 } );
	return [ left, right, g ].filter( Boolean );

}
