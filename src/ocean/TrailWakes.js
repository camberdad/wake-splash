import { UniformBlock, ShaderModule, commonModule } from '../engine/webgpu.js';

// Wakes behind the other craft (the AI racers and the online racers): the player's own craft drives
// the full wave simulation (WakeSim, one hull), the rest leave these.
//
// Each craft keeps a trail of where its transom has been (a ring of points: x, z, speed, time), the
// nearest TRAIL_MAX to the camera go to the water shader every frame, newest first. Per pixel near a
// trail (a bounding-box test first), the nearest point on the polyline gives the distance behind the
// bow s, the lateral offset n, the age of the water there and the craft's speed when it passed, and
// from those:
//
//   Kelvin wake   the divergent crests in echelon along the cusp lines (the V, half-angle 19.5 deg,
//                 narrowing with the Froude number as a planing hull's does), the transverse waves
//                 inside it; normal-mapped (slopes added to the sea's), dying away with age
//   foam          the churned prop wash down the middle, white on the young crests near the boat; its
//                 edges eaten away by boiling cellular noise fixed in the water, so the trail tears
//                 into lace and dissolves instead of ending in a soft line (the sea's foam pattern then
//                 shades it like any other foam)
//
// WGSL (this.module, uniform `trailWake`):
//   struct TrailWakeFrag { slopes: vec2f, foam: f32, aeration: f32 }
//   fn trailWakeFragment( xz: vec2f ) -> TrailWakeFrag

export const TRAIL_MAX = 8;
export const TRAIL_N = 24;
const MAX_AGE = 8; // s

export class TrailWakes {

	constructor() {

		this.params = new UniformBlock( 'TrailWakeParams', {
			pts: [ `vec4f[${ TRAIL_MAX * TRAIL_N }]`, new Float32Array( TRAIL_MAX * TRAIL_N * 4 ) ], // x, z, speed, age
			info: [ `vec4f[${ TRAIL_MAX }]`, new Float32Array( TRAIL_MAX * 4 ) ], // points, half beam, length, -
			box: [ `vec4f[${ TRAIL_MAX }]`, new Float32Array( TRAIL_MAX * 4 ) ], // min x, min z, max x, max z
			count: [ 'f32', 0 ],
		} );
		this.trails = new Map();
		this.module = new ShaderModule( {
			name: 'trailWake',
			deps: [ commonModule ],
			uniforms: this.params,
			uniformName: 'trailWake',
			code: WGSL,
		} );

	}

	// crafts: [ { key, x, z, fx, fz (heading, unit), u (m/s), L, B } ]; now (s); cam: { x, z }
	update( now, crafts, cam ) {

		const live = new Set();
		for ( const c of crafts ) {

			live.add( c.key );
			let tr = this.trails.get( c.key );
			if ( ! tr ) this.trails.set( c.key, tr = { pts: [] } );
			const tx = c.x - c.fx * c.L * 0.5, tz = c.z - c.fz * c.L * 0.5;
			const last = tr.pts[ 0 ];
			const moved = last ? Math.hypot( tx - last.x, tz - last.z ) : Infinity;
			// put back on the course: a fresh trail
			if ( last && moved > 60 ) tr.pts.length = 0;
			if ( ! tr.pts.length || moved > Math.max( 1.5, Math.min( 6, c.L * 0.5 ) ) || now - last.t > 0.6 ) {

				tr.pts.unshift( { x: tx, z: tz, u: c.u, t: now } );
				if ( tr.pts.length > TRAIL_N - 1 ) tr.pts.length = TRAIL_N - 1;

			}

			while ( tr.pts.length && now - tr.pts[ tr.pts.length - 1 ].t > MAX_AGE ) tr.pts.pop();
			tr.head = { x: tx, z: tz, u: c.u };
			tr.L = c.L;
			tr.B = c.B;
			tr.d = cam ? Math.hypot( c.x - cam.x, c.z - cam.z ) : 0;

		}

		for ( const k of [ ...this.trails.keys() ] ) if ( ! live.has( k ) ) this.trails.delete( k );
		const list = [ ...this.trails.values() ].filter( ( t ) => t.pts.length ).sort( ( a, b ) => a.d - b.d ).slice( 0, TRAIL_MAX );
		const P = this.params.fields.pts.value, I = this.params.fields.info.value, Bx = this.params.fields.box.value;
		let c = 0;
		for ( const tr of list ) {

			// (the live transom position first, unless a point was just laid there: no zero-length segments)
			const h = tr.head, p0 = tr.pts[ 0 ];
			const pts = ( Math.hypot( h.x - p0.x, h.z - p0.z ) > 0.3 ? [ { ...h, t: now }, ...tr.pts ] : tr.pts.slice() ).slice( 0, TRAIL_N );
			if ( pts.length < 2 ) continue;
			let x0 = Infinity, z0 = Infinity, x1 = - Infinity, z1 = - Infinity, len = 0;
			for ( let i = 0; i < pts.length; i ++ ) {

				const p = pts[ i ], o = ( c * TRAIL_N + i ) * 4;
				P[ o ] = p.x; P[ o + 1 ] = p.z; P[ o + 2 ] = p.u; P[ o + 3 ] = now - p.t;
				x0 = Math.min( x0, p.x ); z0 = Math.min( z0, p.z ); x1 = Math.max( x1, p.x ); z1 = Math.max( z1, p.z );
				if ( i ) len += Math.hypot( p.x - pts[ i - 1 ].x, p.z - pts[ i - 1 ].z );

			}

			// the V spreads to ~0.36 of the trail's length either side (plus the beam and a crest)
			const m = Math.min( 50, 0.36 * ( len + tr.L ) + tr.B + 4 );
			Bx.set( [ x0 - m, z0 - m, x1 + m, z1 + m ], c * 4 );
			I.set( [ pts.length, tr.B / 2, tr.L, 0 ], c * 4 );
			c ++;

		}

		this.params.fields.count.value = c;

	}

	clear() {

		this.trails.clear();
		this.params.fields.count.value = 0;

	}

}

const WGSL = /* wgsl */`
struct TrailWakeFrag { slopes: vec2f, foam: f32, aeration: f32 };

fn twHash( p: vec2f ) -> vec2f {
	let q = vec2f( dot( p, vec2f( 127.1, 311.7 ) ), dot( p, vec2f( 269.5, 183.3 ) ) );
	return fract( sin( q ) * 43758.5453 );
}

// cellular noise (distance to the nearest feature point), the points slowly orbiting so it boils
fn twCell( p: vec2f, t: f32 ) -> f32 {
	let i = floor( p ); let f = fract( p );
	var d = 8.0;
	for ( var y = -1; y <= 1; y++ ) {
		for ( var x = -1; x <= 1; x++ ) {
			let g = vec2f( f32( x ), f32( y ) );
			let h = twHash( i + g );
			let o = 0.5 + 0.45 * sin( t * ( 0.6 + h.yx ) + 6.2831853 * h );
			let r = g + o - f;
			d = min( d, dot( r, r ) );
		}
	}
	return sqrt( d );
}

// two octaves: high on the lace between the cells (fixed in the water: world xz)
fn twFoamNoise( xz: vec2f, t: f32 ) -> f32 {
	let a = twCell( xz * 0.55, t * 0.35 );
	let b = twCell( xz * 1.7 + vec2f( 3.1, 7.7 ), t * 0.6 );
	return 1.0 - ( a * 0.62 + b * 0.38 );
}

fn trailWakeFragment( xz: vec2f ) -> TrailWakeFrag {
	var o: TrailWakeFrag;
	o.slopes = vec2f( 0.0 ); o.foam = 0.0; o.aeration = 0.0;
	let nc = i32( trailWake.count );
	for ( var c = 0; c < ${ TRAIL_MAX }; c++ ) {
		if ( c >= nc ) { break; }
		let bx = trailWake.box[ c ];
		if ( xz.x < bx.x || xz.y < bx.y || xz.x > bx.z || xz.y > bx.w ) { continue; }
		let info = trailWake.info[ c ];
		let np = i32( info.x );
		let hb = info.y; let L = info.z;
		// the nearest point on the trail
		var best = 1e12; var s = 0.0; var n = 0.0; var age = 0.0; var u = 0.0; var tdir = vec2f( 0.0, 1.0 );
		var acc = 0.0;
		for ( var i = 0; i < ${ TRAIL_N - 1 }; i++ ) {
			if ( i + 1 >= np ) { break; }
			let a = trailWake.pts[ c * ${ TRAIL_N } + i ];
			let b = trailWake.pts[ c * ${ TRAIL_N } + i + 1 ];
			let ab = b.xy - a.xy;
			let len = length( ab );
			if ( len < 0.05 ) { continue; }
			let t = ab / len;
			let ap = xz - a.xy;
			let along = dot( ap, t );
			// (ahead of the transom the first segment runs on, so the hull's own water is found)
			let h = select( clamp( along, 0.0, len ), min( along, len ), i == 0 );
			let q = ap - t * h;
			let d2 = dot( q, q );
			if ( d2 < best ) {
				best = d2;
				let f = clamp( h / len, 0.0, 1.0 );
				s = acc + h;
				n = t.x * ap.y - t.y * ap.x;
				age = mix( a.w, b.w, f );
				u = mix( a.z, b.z, f );
				tdir = t;
			}
			acc += len;
		}
		if ( best > 1e11 ) { continue; }
		let sb = s + L * 0.85; // from the bow
		if ( sb <= 0.0 || u < 1.0 ) { continue; }
		let an = abs( n );
		let spd = clamp( u / 25.0, 0.0, 1.0 );
		let fr = u / sqrt( 9.81 * max( L, 1.0 ) );
		// ---- Kelvin wake
		let fade = exp( - age / 7.0 ) * smoothstep( 1.0, 5.0, u );
		let lam = clamp( 0.3 * L + 0.012 * u * u, 1.5, 10.0 );
		let k = 6.2831853 / lam;
		let tanA = 0.3536 * clamp( 1.6 / max( fr, 1.0 ), 0.45, 1.0 );
		let cusp = sb * tanA + hb;
		let w = 0.6 + sb * 0.1 + lam * 0.45;
		let x = ( an - cusp ) / w;
		let env = exp( - x * x );
		let inner = select( 0.0, smoothstep( hb, cusp, an ) * 0.45, an < cusp );
		let amp = 0.1 * sqrt( L ) * ( 0.35 + 0.65 * spd ) * fade * max( env, inner ) / ( 1.0 + sb * 0.025 );
		let cb = 0.82; let sbt = 0.57; // crests at ~35 deg to the track
		let ph = k * ( an * cb - sb * sbt );
		let side = vec2f( - tdir.y, tdir.x ) * sign( n + 1e-5 );
		var sl = amp * k * cos( ph ) * ( side * cb - tdir * sbt );
		// the transverse waves inside the V, long and low
		let lt = clamp( 6.2831853 * u * u / 9.81, 4.0, 40.0 );
		let kt = 6.2831853 / lt;
		let inV = smoothstep( cusp, cusp * 0.6, an );
		sl += 0.25 * 0.1 * sqrt( L ) * fade * inV * kt * cos( kt * sb ) * tdir / ( 1.0 + sb * 0.02 ) * 6.0;
		let m = length( sl );
		o.slopes += sl * min( 1.0, 0.5 / max( m, 1e-5 ) );
		// ---- foam: the wash down the middle, the young crests near the boat
		let wc = hb * ( 0.55 + sb * 0.012 ) + 0.2;
		let wy = an / wc;
		let washFade = exp( - age / 2.2 ) * smoothstep( 3.0, 9.0, u );
		let wash = exp( - wy * wy ) * washFade;
		let crest = pow( max( sin( ph ), 0.0 ), 8.0 ) * env * exp( - age / 0.9 ) * spd;
		let src = wash * ( 0.3 + 0.3 * spd ) + crest * 0.25;
		if ( src > 0.01 ) {
			let nz = twFoamNoise( xz, frame.time );
			// the thinner (and older) the foam, the more of the lace it takes to show: the edges and the
			// tail tear apart into streaks and patches
			let edge = clamp( 1.0 - src * 1.6 + age * 0.06, 0.0, 1.0 );
			let keep = smoothstep( edge * 0.8, edge * 0.8 + 0.18, nz );
			o.foam += src * keep;
			o.aeration += wash * 0.4;
		}
	}
	return o;
}
`;
