// The geometry of a race course (no rendering: CourseView draws it): a smooth line through the track's
// control points sampled every metre or so, the buoy gates along it, the start grid, and the lookups the
// race needs (where along the course a craft is, the course direction there).

const STEP = 2; // m between samples

function catmullCentripetal( P, closed, perSeg = 24 ) {

	// centripetal Catmull-Rom (no cusps or loops in tight corners)
	const n = P.length;
	const out = [];
	const get = ( i ) => closed ? P[ ( i + n ) % n ] : P[ Math.max( 0, Math.min( n - 1, i ) ) ];
	const segs = closed ? n : n - 1;
	for ( let i = 0; i < segs; i ++ ) {

		const p0 = get( i - 1 ), p1 = get( i ), p2 = get( i + 1 ), p3 = get( i + 2 );
		const d = ( a, b ) => Math.max( 1e-4, Math.pow( Math.hypot( b[ 0 ] - a[ 0 ], b[ 1 ] - a[ 1 ] ), 0.5 ) );
		const t0 = 0, t1 = t0 + d( p0, p1 ), t2 = t1 + d( p1, p2 ), t3 = t2 + d( p2, p3 );
		for ( let k = 0; k < perSeg; k ++ ) {

			const t = t1 + ( t2 - t1 ) * k / perSeg;
			const L = ( a, b, ta, tb ) => [ ( ( tb - t ) * a[ 0 ] + ( t - ta ) * b[ 0 ] ) / ( tb - ta ), ( ( tb - t ) * a[ 1 ] + ( t - ta ) * b[ 1 ] ) / ( tb - ta ) ];
			const A1 = L( p0, p1, t0, t1 ), A2 = L( p1, p2, t1, t2 ), A3 = L( p2, p3, t2, t3 );
			const B1 = L( A1, A2, t0, t2 ), B2 = L( A2, A3, t1, t3 );
			out.push( L( B1, B2, t1, t2 ) );

		}

	}

	if ( ! closed ) out.push( P[ n - 1 ].slice() );
	return out;

}

// a closed loop `offset` m off the island's coast (rays from the island's middle: the outermost land on
// each ray, then out to the offset; bays are cut across), smoothed, as n control points
export function coastLoop( terrain, { offset = 120, n = 40, cx = - 40, cz = - 320, minDepth = 4 } = {} ) {

	const R = [];
	const N = 180;
	for ( let i = 0; i < N; i ++ ) {

		const a = i / N * Math.PI * 2;
		const dx = Math.sin( a ), dz = Math.cos( a );
		// outermost land on the ray
		let rl = 0;
		for ( let r = 1400; r > 0; r -= 4 ) {

			if ( terrain.heightAt( cx + dx * r, cz + dz * r ) > - 0.5 ) {

				rl = r;
				break;

			}

		}

		let r = rl + 10;
		for ( ; r < rl + 600; r += 4 ) {

			const x = cx + dx * r, z = cz + dz * r;
			if ( terrain.coastDistance( x, z ).d >= offset && - terrain.heightAt( x, z ) >= minDepth ) break;

		}

		R.push( r );

	}

	// smooth the radii round the loop (and never pull in past what a ray found)
	let S = R.slice();
	for ( let it = 0; it < 6; it ++ ) S = S.map( ( _, i ) => Math.max( R[ i ], ( S[ ( i - 2 + N ) % N ] + S[ ( i - 1 + N ) % N ] * 2 + S[ i ] * 3 + S[ ( i + 1 ) % N ] * 2 + S[ ( i + 2 ) % N ] ) / 9 ) );
	const pts = [];
	for ( let k = 0; k < n; k ++ ) {

		const i = Math.round( k / n * N ) % N;
		const a = i / N * Math.PI * 2;
		pts.push( [ Math.round( cx + Math.sin( a ) * S[ i ] ), Math.round( cz + Math.cos( a ) * S[ i ] ) ] );

	}

	return pts;

}

function ovalPoints( { cx, cz, half, r } ) {

	const pts = [];
	// a stadium: two straights joined by semicircles (clockwise from above: along +x on the north side)
	const arc = ( ox, a0, a1, k ) => {

		for ( let i = 0; i <= k; i ++ ) {

			const a = a0 + ( a1 - a0 ) * i / k;
			pts.push( [ cx + ox + Math.cos( a ) * r, cz + Math.sin( a ) * r ] );

		}

	};

	pts.push( [ cx - half * 0.5, cz - r ], [ cx + half * 0.5, cz - r ] );
	arc( half, - Math.PI / 2, Math.PI / 2, 6 );
	pts.push( [ cx + half * 0.5, cz + r ], [ cx - half * 0.5, cz + r ] );
	arc( - half, Math.PI / 2, Math.PI * 1.5, 6 );
	// drop the duplicate ends of the arcs that land on the straights
	return pts.filter( ( p, i ) => i === 0 || Math.hypot( p[ 0 ] - pts[ i - 1 ][ 0 ], p[ 1 ] - pts[ i - 1 ][ 1 ] ) > 1 );

}

export class CoursePath {

	// opts.reverse: the same course run the other way round (the control points in reverse order)
	constructor( track, terrain = null, opts = {} ) {

		this.track = track;
		this.loop = track.loop !== false;
		this.reverse = !! opts.reverse;
		let P = track.points;
		if ( track.oval ) P = ovalPoints( track.oval );
		if ( track.coast ) P = track.coastPoints || ( terrain ? coastLoop( terrain, { ...track.coast, minDepth: track.minDepth } ) : track.points );
		if ( this.reverse ) P = P.slice().reverse();
		this.control = P;
		const dense = catmullCentripetal( P, this.loop, track.oval ? 10 : 30 );
		// resample at even spacing
		const xs = [], zs = [], ss = [];
		let acc = 0;
		const raw = [ ...dense ];
		if ( this.loop ) raw.push( dense[ 0 ] );
		let cum = [ 0 ];
		for ( let i = 1; i < raw.length; i ++ ) cum.push( cum[ i - 1 ] + Math.hypot( raw[ i ][ 0 ] - raw[ i - 1 ][ 0 ], raw[ i ][ 1 ] - raw[ i - 1 ][ 1 ] ) );
		const total = cum[ cum.length - 1 ];
		const n = Math.max( 2, Math.round( total / STEP ) );
		let j = 0;
		for ( let i = 0; i < ( this.loop ? n : n + 1 ); i ++ ) {

			const s = total * i / n;
			while ( j < cum.length - 2 && cum[ j + 1 ] < s ) j ++;
			const k = ( s - cum[ j ] ) / Math.max( 1e-6, cum[ j + 1 ] - cum[ j ] );
			xs.push( raw[ j ][ 0 ] + ( raw[ j + 1 ][ 0 ] - raw[ j ][ 0 ] ) * k );
			zs.push( raw[ j ][ 1 ] + ( raw[ j + 1 ][ 1 ] - raw[ j ][ 1 ] ) * k );
			ss.push( s );
			acc = s;

		}

		void acc;
		this.x = Float32Array.from( xs );
		this.z = Float32Array.from( zs );
		this.s = Float32Array.from( ss );
		this.n = xs.length;
		this.length = total;
		this.step = total / n;
		// tangents and curvature
		this.tx = new Float32Array( this.n ); this.tz = new Float32Array( this.n ); this.k = new Float32Array( this.n );
		for ( let i = 0; i < this.n; i ++ ) {

			const a = this._idx( i - 1 ), b = this._idx( i + 1 );
			const dx = this.x[ b ] - this.x[ a ], dz = this.z[ b ] - this.z[ a ];
			const l = Math.hypot( dx, dz ) || 1;
			this.tx[ i ] = dx / l; this.tz[ i ] = dz / l;

		}

		for ( let i = 0; i < this.n; i ++ ) {

			const a = this._idx( i - 3 ), b = this._idx( i + 3 );
			let d = Math.atan2( this.tx[ b ], this.tz[ b ] ) - Math.atan2( this.tx[ a ], this.tz[ a ] );
			d = Math.atan2( Math.sin( d ), Math.cos( d ) );
			this.k[ i ] = d / ( 6 * this.step ); // signed curvature (1/m), + = turning left (toward +x of the heading)

		}

		this.buildGates();

	}

	_idx( i ) {

		if ( this.loop ) return ( ( i % this.n ) + this.n ) % this.n;
		return Math.max( 0, Math.min( this.n - 1, i ) );

	}

	// the course at distance s (wrapped on a loop): position, tangent, left normal (+x of the heading)
	at( s, out = {} ) {

		if ( this.loop ) s = ( ( s % this.length ) + this.length ) % this.length;
		else s = Math.max( 0, Math.min( this.length, s ) );
		const f = s / this.step;
		const i = Math.floor( f ), k = f - i;
		const a = this._idx( i ), b = this._idx( i + 1 );
		out.x = this.x[ a ] + ( this.x[ b ] - this.x[ a ] ) * k;
		out.z = this.z[ a ] + ( this.z[ b ] - this.z[ a ] ) * k;
		let tx = this.tx[ a ] + ( this.tx[ b ] - this.tx[ a ] ) * k, tz = this.tz[ a ] + ( this.tz[ b ] - this.tz[ a ] ) * k;
		const l = Math.hypot( tx, tz ) || 1;
		out.tx = tx / l; out.tz = tz / l;
		// left of the heading in this world (yaw = atan2( x, z ): +x is to port of a craft heading +z)
		out.nx = out.tz; out.nz = - out.tx;
		out.k = this.k[ a ] + ( this.k[ b ] - this.k[ a ] ) * k;
		out.s = s;
		return out;

	}

	// nearest course distance to (x, z): searched around `hint` (the last known s) when given
	project( x, z, hint = null, window = 120 ) {

		let best = - 1, bd = Infinity;
		if ( hint === null || ! Number.isFinite( hint ) ) {

			for ( let i = 0; i < this.n; i += 2 ) {

				const d = ( this.x[ i ] - x ) ** 2 + ( this.z[ i ] - z ) ** 2;
				if ( d < bd ) { bd = d; best = i; }

			}

		} else {

			const c = Math.round( hint / this.step ), w = Math.ceil( window / this.step );
			for ( let o = - w; o <= w; o ++ ) {

				const i = this._idx( c + o );
				const d = ( this.x[ i ] - x ) ** 2 + ( this.z[ i ] - z ) ** 2;
				if ( d < bd ) { bd = d; best = i; }

			}

		}

		// refine between the neighbours
		const a = this._idx( best - 1 ), b = this._idx( best + 1 );
		let s = this.s[ best ];
		const ex = this.x[ b ] - this.x[ a ], ez = this.z[ b ] - this.z[ a ];
		const l2 = ex * ex + ez * ez;
		if ( l2 > 1e-6 ) {

			const t = ( ( x - this.x[ best ] ) * ex + ( z - this.z[ best ] ) * ez ) / l2;
			s += t * 2 * this.step;

		}

		if ( this.loop ) s = ( ( s % this.length ) + this.length ) % this.length;
		// signed lateral offset (+ = left of the course)
		const p = this.at( s, this._tmp || ( this._tmp = {} ) );
		const lat = ( x - p.x ) * p.nx + ( z - p.z ) * p.nz;
		return { s, lat, dist: Math.sqrt( bd ) };

	}

	buildGates() {

		const T = this.track;
		const gates = [];
		const width = T.width;
		const spacing = T.spacing;
		const count = this.loop ? Math.max( 4, Math.round( this.length / spacing ) ) : Math.max( 2, Math.round( this.length / spacing ) + 1 );
		const sl = T.slalom;
		for ( let i = 0; i < count; i ++ ) {

			const s = this.loop ? this.length * i / count : this.length * i / ( count - 1 );
			const p = this.at( s );
			let off = 0, w = width;
			const f = s / this.length;
			if ( sl && f > sl[ 0 ] && f < sl[ 1 ] && i > 0 ) {

				off = ( i % 2 ? 1 : - 1 ) * width * 0.55;
				w = width * 0.75;

			}

			// in a tight corner the gate sits a little to the inside (the racing line cuts it)
			off += Math.max( - 0.3, Math.min( 0.3, p.k * 40 ) ) * width * 0.4;
			const cx = p.x + p.nx * off, cz = p.z + p.nz * off;
			gates.push( {
				index: i, s, x: cx, z: cz, tx: p.tx, tz: p.tz, nx: p.nx, nz: p.nz, width: w, off,
				left: { x: cx + p.nx * w / 2, z: cz + p.nz * w / 2 },
				right: { x: cx - p.nx * w / 2, z: cz - p.nz * w / 2 },
				kind: i === 0 ? 'start' : ( ! this.loop && i === count - 1 ? 'finish' : 'gate' ),
			} );

		}

		this.gates = gates;

	}

	// the pit pontoon for an endurance race: beside the course halfway from the start line to the first gate,
	// clear of the gates, on the side with the deeper water. lat: its offset from the line (+ = left)
	pitBox( terrain = null ) {

		const s = this.gates.length > 1 ? this.gates[ 1 ].s * 0.5 : 40;
		const off = this.track.width / 2 + 16;
		let best = null;
		for ( const side of [ 1, - 1 ] ) {

			let d = Infinity;
			for ( let k = - 40; k <= 30; k += 10 ) {

				const q = this.at( s + k );
				for ( const f of [ 0.6, 1, 1.3 ] ) d = Math.min( d, terrain ? - terrain.heightAt( q.x + q.nx * off * f * side, q.z + q.nz * off * f * side ) : 10 );

			}

			if ( ! best || d > best.d ) best = { side, d };

		}

		const p = this.at( s );
		const lat = off * best.side;
		return { s, lat, side: best.side, depth: best.d, x: p.x + p.nx * lat, z: p.z + p.nz * lat, tx: p.tx, tz: p.tz, nx: p.nx, nz: p.nz, yaw: Math.atan2( p.tx, p.tz ) };

	}

	// an endurance race's tank (m of flat-out running): the least that finishes `laps` with `stops` stops,
	// stopping only where you can (the pit, once a lap, from the grid 40 m behind the line), and a little
	// over: enough slack to drive, not enough to skip a stop
	enduranceTank( laps, stops, pitS, slack = 1.07 ) {

		const L = this.length, end = laps * L;
		const passes = [];
		for ( let k = 0; k < laps; k ++ ) passes.push( pitS + k * L );
		const ok = ( T ) => {

			let pos = - 40, n = 0;
			while ( end - pos > T ) {

				let best = null;
				for ( const q of passes ) if ( q > pos && q - pos <= T ) best = q;
				if ( best === null || ++ n > stops ) return false;
				pos = best;

			}

			return true;

		};

		let lo = end / ( stops + 1 ), hi = end + 40;
		for ( let i = 0; i < 40; i ++ ) {

			const m = ( lo + hi ) / 2;
			if ( ok( m ) ) hi = m;
			else lo = m;

		}

		return hi * slack;

	}

	// start grid: slots behind the start line, two or three abreast, staggered
	grid( count, rowGap = 9, abreast = 3 ) {

		const p = this.at( this.loop ? - 12 : 0 );
		const out = [];
		const w = Math.min( this.track.width * 0.8, abreast * 7 );
		for ( let i = 0; i < count; i ++ ) {

			const row = Math.floor( i / abreast ), col = i % abreast;
			const lat = ( abreast === 1 ? 0 : ( col / ( abreast - 1 ) - 0.5 ) * w ) + ( row % 2 ? w / ( abreast * 2 ) : 0 );
			const back = ( this.loop ? 6 : - 8 ) + row * rowGap;
			out.push( { x: p.x - p.tx * back + p.nx * lat, z: p.z - p.tz * back + p.nz * lat, yaw: Math.atan2( p.tx, p.tz ) } );

		}

		return out;

	}

}
