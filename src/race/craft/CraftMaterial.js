import { Vector3, Vector4, Color, DoubleSide } from '../../engine/index.js';
import { standard, physical } from '../../materials/Materials.js';
import { ShaderModule } from '../../engine/gpu/Shader.js';
import { commonModule } from '../../engine/render/wgsl/common.js';

// The race craft's materials.
//
// Geometry uses the GeoKit layout: color = linear albedo, aux = ( roughness, metalness, pattern, tint ).
// tint (aux.w) multiplies the vertex colour by one of the livery colours: 0 none, 1 primary,
// 2 secondary, 3 accent, 4 trim (seat / bottom colour). So a part modelled white comes out in the
// team's colours, and one geometry serves every racer.
//
// pattern (aux.z):
//   0  plain                      20 livery topsides (graphics + race number)
//   21 livery deck / hood          22 hull bottom (antifouling or race bottom paint)
//   23 non-skid mat                24 stitched vinyl (seats)
//   25 carbon fibre                26 chrome / polished stainless
//   27 brushed aluminium           28 rubber / neoprene
//   29 LCD display (emissive)      30 helmet visor (dark mirror)
//   31 rider fabric (life vest)    32 engine cowling (livery colour, gloss)
//   33 chequered banner            34 inflatable PVC (marks, RIB tubes)
//   35 lamp (emissive: nav lights) 36 varnished planked deck (mahogany, caulked seams)
//   37 varnished burl / figured mahogany topsides
//   38 foam deck pad (EVA): brushed grooves in panels, piping round each in the secondary colour
//
// Every hull: wet near the waterline (darker, glossier), and when you have a sponsor their decal on the
// topsides aft (the spon uniform: rgb + on).
//
// Livery (per material: one per racer slot, created up front so their pipelines compile while
// loading): colours A primary, B secondary, C accent, D trim; style:
//   0 solid with a pinstripe   1 swoosh   2 racing stripes   3 two-tone split   4 flames   5 tiger
//   6 offshore (a dark field sweeping up aft under pinstripes; stripes over the deck)   7 shards
// flake (metal flake under clear coat, bass boats), race number (0 = none).
export const PAT = {
	plain: 0, hull: 20, deck: 21, bottom: 22, nonskid: 23, vinyl: 24, carbon: 25, chrome: 26,
	alu: 27, rubber: 28, lcd: 29, visor: 30, fabric: 31, cowl: 32, checker: 33, inflatable: 34,
	lamp: 35, wood: 36, burl: 37, pad: 38,
};
export const TINT = { none: 0, primary: 1, secondary: 2, accent: 3, trim: 4 };

const craftModule = new ShaderModule( {
	name: 'craftLivery',
	deps: [ commonModule ],
	code: /* wgsl */`
fn crHash( p: vec3f ) -> f32 { return fract( sin( dot( p, vec3f( 127.1, 311.7, 74.7 ) ) ) * 43758.5453 ); }
fn crNoise( p: vec3f ) -> f32 {
	let i = floor( p ); let f = fract( p ); let u = f * f * ( 3.0 - 2.0 * f );
	let a = mix( mix( crHash( i ), crHash( i + vec3f( 1, 0, 0 ) ), u.x ), mix( crHash( i + vec3f( 0, 1, 0 ) ), crHash( i + vec3f( 1, 1, 0 ) ), u.x ), u.y );
	let b = mix( mix( crHash( i + vec3f( 0, 0, 1 ) ), crHash( i + vec3f( 1, 0, 1 ) ), u.x ), mix( crHash( i + vec3f( 0, 1, 1 ) ), crHash( i + vec3f( 1, 1, 1 ) ), u.x ), u.y );
	return mix( a, b, u.z );
}
fn crFbm( p: vec3f ) -> f32 { return crNoise( p ) * 0.55 + crNoise( p * 2.13 + 7.1 ) * 0.3 + crNoise( p * 4.7 + 3.3 ) * 0.15; }
fn crBump( P: vec3f, N: vec3f, height: f32 ) -> vec3f {
	let dPdx = dpdx( P ); let dPdy = dpdy( P );
	let r1 = cross( dPdy, N ); let r2 = cross( N, dPdx );
	let det = dot( dPdx, r1 );
	let grad = sign( det ) * ( dpdx( height ) * r1 + dpdy( height ) * r2 );
	return normalize( abs( det ) * N - grad + N * 1e-12 );
}
// anti-aliased band: 1 inside d < 0, 0 outside
fn crFill( d: f32 ) -> f32 { let w = fwidth( d ) + 1e-5; return 1.0 - smoothstep( -w, w, d ); }
fn crIs( p: f32, v: f32 ) -> f32 { return select( 0.0, 1.0, abs( p - v ) < 0.5 ); }

// signed distance to a 7-segment digit in a 0.6 x 1 cell (p in cell units, origin bottom-left)
fn crSeg( p: vec2f, a: vec2f, b: vec2f ) -> f32 {
	let pa = p - a; let ba = b - a;
	let h = clamp( dot( pa, ba ) / dot( ba, ba ), 0.0, 1.0 );
	return length( pa - ba * h ) - 0.085;
}
fn crDigit( p: vec2f, d: i32 ) -> f32 {
	// segment masks for 0-9: bits a b c d e f g
	var m = array<u32, 10>( 0x3Fu, 0x06u, 0x5Bu, 0x4Fu, 0x66u, 0x6Du, 0x7Du, 0x07u, 0x7Fu, 0x6Fu );
	let bits = m[ u32( clamp( d, 0, 9 ) ) ];
	let w = 0.5; let h = 0.9; let x0 = 0.05; let y0 = 0.05; let ym = y0 + h * 0.5;
	var r = 1e3;
	if ( ( bits & 1u ) != 0u ) { r = min( r, crSeg( p, vec2f( x0, y0 + h ), vec2f( x0 + w, y0 + h ) ) ); }
	if ( ( bits & 2u ) != 0u ) { r = min( r, crSeg( p, vec2f( x0 + w, y0 + h ), vec2f( x0 + w, ym ) ) ); }
	if ( ( bits & 4u ) != 0u ) { r = min( r, crSeg( p, vec2f( x0 + w, ym ), vec2f( x0 + w, y0 ) ) ); }
	if ( ( bits & 8u ) != 0u ) { r = min( r, crSeg( p, vec2f( x0, y0 ), vec2f( x0 + w, y0 ) ) ); }
	if ( ( bits & 16u ) != 0u ) { r = min( r, crSeg( p, vec2f( x0, ym ), vec2f( x0, y0 ) ) ); }
	if ( ( bits & 32u ) != 0u ) { r = min( r, crSeg( p, vec2f( x0, y0 + h ), vec2f( x0, ym ) ) ); }
	if ( ( bits & 64u ) != 0u ) { r = min( r, crSeg( p, vec2f( x0, ym ), vec2f( x0 + w, ym ) ) ); }
	return r;
}
// race number (1-99) in a plate: q in plate units (x across 0..1.6, y 0..1); returns ( plate, ink )
fn crNumber( q: vec2f, num: f32 ) -> vec2f {
	let n = i32( num + 0.5 );
	let tens = n / 10; let ones = n % 10;
	let plate = max( max( -q.x, q.x - 1.6 ), max( -q.y, q.y - 1.0 ) );
	var ink = 1e3;
	if ( tens > 0 ) {
		ink = min( crDigit( ( q - vec2f( 0.18, 0.05 ) ) / 0.9, tens ), crDigit( ( q - vec2f( 0.86, 0.05 ) ) / 0.9, ones ) ) * 0.9;
	} else {
		ink = crDigit( ( q - vec2f( 0.52, 0.05 ) ) / 0.9, ones ) * 0.9;
	}
	return vec2f( crFill( plate - 0.08 ), crFill( ink ) );
}
`,
} );

// the livery: graphics on the topsides (h 0 chine .. 1 sheer, u 0 stern .. 1 bow) -> colour + mask
const LIVERY_WGSL = /* wgsl */`
	let L = mat.dims.x;
	let u = clamp( lp.z / L + 0.5, 0.0, 1.0 );
	let hh = ( lp.y - mat.dims.y ) / max( mat.dims.z - mat.dims.y, 0.01 );
	let style = mat.style.x;
	var paint = mat.colA;
	// a pinstripe under the sheer on every style
	let pin = crFill( abs( hh - 0.86 ) - 0.018 );
	if ( style < 0.5 ) {
		paint = mix( paint, mat.colC, pin );
	} else if ( style < 1.5 ) {
		// swoosh: two bands sweeping up toward the bow, tapering to a point
		let c1 = 0.12 + 0.55 * pow( u, 1.4 );
		let w1 = 0.2 * ( 1.0 - smoothstep( 0.55, 0.98, u ) ) + 0.01;
		let b1 = crFill( abs( hh - c1 ) - w1 );
		let c2 = c1 + w1 + 0.09;
		let w2 = 0.05 * ( 1.0 - smoothstep( 0.4, 0.92, u ) );
		let b2 = crFill( abs( hh - c2 ) - w2 ) * step( 0.06, u );
		paint = mix( mix( paint, mat.colB, b1 ), mat.colC, b2 );
	} else if ( style < 2.5 ) {
		// racing stripes along the sheer
		let s1 = crFill( abs( hh - 0.66 ) - 0.1 );
		let s2 = crFill( abs( hh - 0.44 ) - 0.035 );
		paint = mix( mix( paint, mat.colB, s1 ), mat.colC, s2 );
	} else if ( style < 3.5 ) {
		// two-tone split: the lower part secondary, an angled break with an accent edge
		let line = 0.45 + 0.25 * u - 0.15 * smoothstep( 0.7, 1.0, u );
		let lo = crFill( hh - line );
		let edge = crFill( abs( hh - line - 0.035 ) - 0.02 );
		paint = mix( mix( paint, mat.colB, lo ), mat.colC, edge );
	} else if ( style < 4.5 ) {
		// flames licking aft from the bow
		let fl = crFbm( vec3f( u * 9.0, hh * 3.0, 1.7 ) );
		let tongue = hh - 0.5 + 0.45 * sin( hh * 18.0 + fl * 4.0 ) * 0.25;
		let reach = 0.35 + 0.35 * fl + 0.18 * sin( hh * 21.0 ) ;
		let f = crFill( ( 1.0 - u ) - reach - abs( tongue ) * 0.25 );
		let core = crFill( ( 1.0 - u ) - reach * 0.65 - abs( tongue ) * 0.25 );
		paint = mix( mix( paint, mat.colB, f ), mat.colC, core );
	} else if ( style > 5.5 && style < 6.5 ) {
		// offshore: a dark field sweeping up aft under twin pinstripes, a long band under the sheer
		let edgeL = 0.22 + 0.9 * pow( 1.0 - u, 1.7 );
		let d = hh - edgeL;
		let field = crFill( d );
		let p1 = crFill( abs( d - 0.05 ) - 0.014 );
		let p2 = crFill( abs( d - 0.11 ) - 0.008 ) * smoothstep( 0.05, 0.15, u );
		let band = crFill( abs( hh - 0.74 ) - 0.045 ) * smoothstep( 0.03, 0.2, u ) * ( 1.0 - smoothstep( 0.9, 0.99, u ) );
		let bandPin = crFill( abs( hh - 0.665 ) - 0.008 ) * smoothstep( 0.03, 0.2, u ) * ( 1.0 - smoothstep( 0.9, 0.99, u ) );
		paint = mix( paint, mat.colB, max( field, band ) );
		paint = mix( paint, mat.colC, max( max( p1, p2 ), bandPin ) );
	} else if ( style > 6.5 && style < 7.5 ) {
		// shards: angled stripes of varied width raking forward from the stern, thinning out toward the
		// bow, each with an accent edge
		let sl = u * 3.4 + hh * 0.75;
		let id = floor( sl * 2.2 );
		let f = fract( sl * 2.2 );
		let w = 0.16 + 0.22 * crHash( vec3f( id, 1.3, 2.1 ) );
		let on = step( 0.3, crHash( vec3f( id, 4.7, 9.2 ) ) ) * ( 1.0 - smoothstep( 0.62, 0.86, u + hh * 0.15 ) );
		let shard = crFill( abs( f - 0.5 ) - w * 0.5 ) * on;
		let edge = crFill( abs( f - 0.5 - w * 0.5 - 0.05 ) - 0.025 ) * on;
		let base2 = crFill( hh - 0.16 ); // a dark boot stripe along the chine
		paint = mix( paint, mat.colB, max( shard, base2 ) );
		paint = mix( paint, mat.colC, edge );
	} else {
		// tiger stripes
		let st = sin( ( u * 26.0 + hh * 5.0 ) + crFbm( vec3f( u * 6.0, hh * 4.0, 3.0 ) ) * 5.0 );
		let t = crFill( st - 0.55 ) * smoothstep( 0.0, 0.25, u );
		paint = mix( paint, mat.colB, t );
	}
	// the race number in a white plate on both sides, toward the bow
	if ( mat.style.z > 0.5 ) {
		let side = select( 1.0, -1.0, lp.x > 0.0 ); // reads left to right from either side
		let ph = mat.num.x; // plate height (m)
		let q = vec2f( ( ( lp.z - mat.num.y ) * side ) / ph + 0.8, ( lp.y - mat.num.z ) / ph + 0.5 );
		let nb = crNumber( q, mat.style.z );
		paint = mix( paint, vec3f( 0.9, 0.9, 0.88 ), nb.x );
		paint = mix( paint, vec3f( 0.012, 0.012, 0.014 ), nb.y * nb.x );
	}
`;

// The HD detail layer (the end-game boats: def.hd, see HD_DEFAULTS), on the painted shell:
//   seams      engraved panel lines across the boat every `panel` m (and along the deck / cowls)
//   fasteners  flush screw heads beside the cross seams (hydroplane sponsons and cowls)
//   wear       paint worn through on the sharp edges (from the surface's curvature), in chips
//   grime      dirty streaks along the waterline, heavier aft; dried spray spots up the topsides
//   pearl      a pearl / candy shift toward the accent colour at grazing angles, metallic highlights
//   shading    the topsides darken toward the chine and the bottom toward the keel (contact shading)
const HD_WGSL = /* wgsl */`
		let hdS = mat.hd.x; let hdW = mat.hd.y; let hdG = mat.hd.z; let hdP = mat.hd.w;
		let hdAO = mat.hdB.x; let hdR = mat.hdB.y; let pan = max( mat.hdB.z, 0.2 );
		let isSide = pat < 20.5;
		let isBottom = pat > 21.5 && pat < 22.5;
		let hu = clamp( lp.z / mat.dims.x + 0.5, 0.0, 1.0 );
		let hh2 = clamp( ( lp.y - mat.dims.y ) / max( mat.dims.z - mat.dims.y, 0.01 ), -0.5, 1.5 );
		// fade the fine detail out where a pixel spans more than ~2 cm (no shimmer far off)
		let pxw = length( fwidth( lp ) );
		let near = 1.0 - smoothstep( 0.006, 0.025, pxw );
		// panel seams: across the boat, and (deck / cowls) along it
		let sz = abs( fract( lp.z / pan + 0.5 ) - 0.5 ) * pan;
		let lw = pan * 0.55;
		let sxl = abs( fract( abs( lp.x ) / lw + 0.5 ) - 0.5 ) * lw;
		var sd = sz;
		if ( ! isSide && ! isBottom ) { sd = min( sz, sxl + select( 0.0, 1.0, abs( lp.x ) < lw * 0.5 ) ); }
		let aw = fwidth( sd ) + 1e-5;
		let seam = ( 1.0 - smoothstep( 0.0022 - aw, 0.0022 + aw, sd ) ) * near * select( 1.0, 0.0, isBottom );
		col = col * ( 1.0 - seam * 0.6 * hdS );
		h = h - seam * 0.0012 * hdS;
		// fasteners: a row each side of the cross seams
		let along = select( abs( lp.x ), lp.y, isSide );
		let fq = vec2f( abs( sz ) - 0.018, ( fract( along / 0.1 ) - 0.5 ) * 0.1 );
		let fd = length( fq ) - 0.0048;
		let fast = crFill( fd ) * near * hdR * select( 1.0, 0.0, isBottom );
		col = mix( col, vec3f( 0.5, 0.51, 0.53 ), fast );
		metal = mix( metal, 1.0, fast );
		rough = mix( rough, 0.3, fast );
		h = h + fast * 0.0003 - crFill( fd + 0.0012 ) * near * hdR * 0.0002;
		// edge wear: where the surface curves hard (rounded edges, rims, lips), in chips
		let curv = length( fwidth( in.N ) ) / max( length( fwidth( P ) ), 1e-5 );
		let chips = smoothstep( 0.42, 0.62, crFbm( lp * 22.0 ) );
		let worn = smoothstep( 8.0, 32.0, curv ) * chips * hdW;
		let primer = vec3f( dot( col, vec3f( 0.3333 ) ) ) * 1.15 + vec3f( 0.05 );
		col = mix( col, primer, worn * 0.75 );
		rough = mix( rough, 0.6, worn );
		cc = cc * ( 1.0 - worn * 0.7 );
		// grime: streaks along the waterline, heavier aft; the bottom all over; dried spray spots higher up
		let low = select( select( 0.25, 1.0, isBottom ), 1.0 - smoothstep( 0.0, 0.45, hh2 ), isSide );
		let streak = crNoise( vec3f( lp.z * 1.3, lp.y * 48.0, lp.x * 1.7 ) ) * 0.6 + crFbm( lp * 2.6 ) * 0.5;
		let gm = low * mix( 1.0, 0.45, hu ) * smoothstep( 0.42, 0.85, streak ) * hdG;
		col = mix( col, col * vec3f( 0.6, 0.58, 0.52 ) + vec3f( 0.025, 0.022, 0.016 ), gm );
		rough = mix( rough, 0.62, gm * 0.6 );
		let spots = pow( crNoise( lp * 130.0 ), 9.0 ) * near * hdG * select( 0.3, 1.0, isSide ) * smoothstep( 0.1, 0.5, hh2 );
		col = col + vec3f( spots * 0.18 );
		// pearl / candy shift toward the accent at grazing angles; metallic highlights
		let fres = pow( 1.0 - clamp( dot( in.N, in.V ), 0.0, 1.0 ), 3.0 );
		col = mix( col, col * 0.55 + mat.colC * 0.45, fres * hdP * 0.6 );
		metal = mix( metal, 0.35, hdP * 0.5 * ( 1.0 - worn ) );
		rough = mix( rough, rough * 0.7, hdP * 0.5 );
		// contact shading: darker toward the chine (topsides) and the keel (bottom)
		let shadeT = select( select( 1.0, smoothstep( -0.3, 0.2, lp.y ), isBottom ), smoothstep( 0.0, 0.6, hh2 ), isSide );
		col = col * mix( 1.0 - 0.3 * hdAO, 1.0, shadeT );
`;

// the HD layer's settings when a craft has def.hd (any of them can be overridden per craft)
export const HD_DEFAULTS = { seams: 1, wear: 0.45, grime: 0.5, pearl: 0.5, shading: 0.6, fasteners: 0.8, panel: 1.2 };

export function createCraftMaterial( name = 'craft' ) {

	const m = standard( {
		vertexColors: true,
		side: DoubleSide,
		modules: [ craftModule ],
		attributes: { aux: 'vec4f' },
		varyings: { vAux: 'vec4f', vLocal: 'vec3f' },
		uniforms: {
			colA: [ 'vec3f', new Color( 0.8, 0.05, 0.05 ) ],
			colB: [ 'vec3f', new Color( 0.9, 0.9, 0.9 ) ],
			colC: [ 'vec3f', new Color( 0.02, 0.02, 0.02 ) ],
			colD: [ 'vec3f', new Color( 0.03, 0.03, 0.035 ) ],
			// x style, y metal flake 0..1, z race number, w gloss (0..1)
			style: [ 'vec4f', new Vector4( 1, 0, 7, 1 ) ],
			// x length, y topsides bottom (chine) height, z topsides top (sheer) height, w hull deck colour mix
			dims: [ 'vec3f', new Vector3( 3.3, 0, 0.4 ) ],
			// race number plate: x plate height (m), y centre z, z centre y
			num: [ 'vec3f', new Vector3( 0.18, 0.9, 0.2 ) ],
			// the sponsor's decal: rgb, w on (0 / 1)
			spon: [ 'vec4f', new Vector4( 0, 0, 0, 0 ) ],
			// the HD detail layer (HD_DEFAULTS, def.hd; all 0 = off): x panel seams, y edge wear, z grime,
			// w pearl; hdB: x shading (contact darkening), y fasteners along the seams, z panel size (m)
			hd: [ 'vec4f', new Vector4( 0, 0, 0, 0 ) ],
			hdB: [ 'vec4f', new Vector4( 0, 0, 1.2, 0 ) ],
		},
		vertex: /* wgsl */`
	o.vAux = v.aux;
	o.vLocal = v.position;
`,
	} );
	m.name = name;
	m.setDefine( 'CLEARCOAT', 1 );
	m.underwaterLighting = 'hull';
	m.surface = /* wgsl */`
	let base = in.color.rgb;
	var rough = in.vs.vAux.x;
	var metal = in.vs.vAux.y;
	let pat = in.vs.vAux.z;
	let tint = in.vs.vAux.w;
	let lp = in.vs.vLocal;
	let P = in.P;
	var col = base;
	var h = 0.0;
	var cc = 0.0;
	var ccR = 0.08;
	var emis = vec3f( 0.0 );
	// team colours
	if ( tint > 0.5 ) {
		var tc = mat.colA;
		if ( tint > 1.5 ) { tc = mat.colB; }
		if ( tint > 2.5 ) { tc = mat.colC; }
		if ( tint > 3.5 ) { tc = mat.colD; }
		col = base * tc;
	}
	if ( pat > 19.5 && pat < 20.5 ) {
		${ LIVERY_WGSL }
		col = paint;
		cc = mat.style.w; ccR = 0.04;
		rough = mix( 0.35, 0.12, mat.style.w );
	} else if ( pat > 20.5 && pat < 21.5 ) {
		// deck / hood: the primary colour (a part tinted otherwise keeps its tint)
		if ( tint < 0.5 ) {
			col = mat.colA * base;
			// the offshore liveries carry their stripes over the deck (low, deck-height faces only)
			let ax = abs( lp.x );
			let low = 1.0 - smoothstep( mat.dims.z + 0.25, mat.dims.z + 0.35, lp.y );
			let uu = clamp( lp.z / mat.dims.x + 0.5, 0.0, 1.0 );
			let taper = 1.0 - smoothstep( 0.7, 0.95, uu );
			if ( mat.style.x > 5.5 && mat.style.x < 6.5 ) {
				let s1 = crFill( abs( ax - 0.32 ) - 0.09 ) * taper;
				let s2 = crFill( abs( ax - 0.46 ) - 0.012 ) * taper;
				col = mix( mix( col, mat.colB * base, s1 * low ), mat.colC * base, s2 * low );
			} else if ( mat.style.x > 6.5 && mat.style.x < 7.5 ) {
				let sl = lp.z * 0.9 + ax * 1.6;
				let id = floor( sl * 1.6 );
				let f = fract( sl * 1.6 );
				let on = step( 0.35, crHash( vec3f( id, 2.9, 5.1 ) ) );
				let w = 0.18 + 0.2 * crHash( vec3f( id, 7.3, 1.9 ) );
				let shard = crFill( abs( f - 0.5 ) - w * 0.5 ) * on * crFill( ax - 0.75 ) * taper;
				let edge = crFill( abs( f - 0.5 - w * 0.5 - 0.06 ) - 0.025 ) * on * crFill( ax - 0.75 ) * taper;
				col = mix( mix( col, mat.colB * base, shard * low ), mat.colC * base, edge * low );
			}
		}
		cc = mat.style.w; ccR = 0.05;
		rough = mix( 0.4, 0.14, mat.style.w );
	} else if ( pat > 21.5 && pat < 22.5 ) {
		// hull bottom: trim colour, a little duller, scuffed
		let sc = crFbm( lp * vec3f( 6.0, 30.0, 2.0 ) );
		col = mat.colD * base * mix( 0.85, 1.05, sc );
		rough = 0.35 + sc * 0.2;
		cc = 0.5 * mat.style.w; ccR = 0.15;
	} else if ( pat > 22.5 && pat < 23.5 ) {
		// non-skid mat: a fine diamond tread
		let q = vec2f( lp.x * 70.0 + lp.z * 70.0, lp.x * 70.0 - lp.z * 70.0 );
		let d = abs( fract( q ) - 0.5 );
		let tread = smoothstep( 0.32, 0.18, max( d.x, d.y ) );
		let aa = 1.0 - smoothstep( 0.4, 1.4, fwidth( q.x ) );
		col = base * ( 0.85 + tread * 0.25 * aa );
		h = tread * 0.0006 * aa;
		rough = 0.85;
	} else if ( pat > 23.5 && pat < 24.5 ) {
		// stitched vinyl: grain, a soft sheen, seams with stitching
		let g = crNoise( lp * 420.0 );
		let seamD = min( abs( abs( lp.x ) - 0.1 ), abs( fract( lp.z * 4.0 ) - 0.5 ) * 0.25 );
		let seam = 1.0 - smoothstep( 0.004, 0.009, seamD );
		let stitch = seam * step( 0.5, fract( ( lp.z + lp.x ) * 160.0 ) );
		// (the secondary / accent colours tint it: piping, a contrast panel; trim-tinted seats stay as modelled)
		let vb = select( base, col, tint > 1.5 && tint < 3.5 );
		col = vb * ( 0.92 + g * 0.12 ) * ( 1.0 - seam * 0.35 ) + vec3f( stitch * 0.12 );
		h = g * 0.0002 - seam * 0.0015;
		rough = 0.42 + g * 0.1;
		cc = 0.25; ccR = 0.3;
	} else if ( pat > 24.5 && pat < 25.5 ) {
		// carbon fibre twill under a clear coat
		let q = ( lp.xz + vec2f( lp.y * 0.7 ) ) * 120.0;
		let cell = floor( q );
		let f = fract( q );
		let dir = ( i32( cell.x + cell.y ) & 1 ) == 0;
		let weave = select( sin( f.y * 3.14159 ), sin( f.x * 3.14159 ), dir );
		let aa = 1.0 - smoothstep( 0.3, 1.2, fwidth( q.x ) );
		col = base * ( 0.55 + weave * 0.6 * aa + 0.3 * ( 1.0 - aa ) );
		rough = 0.35;
		cc = 1.0; ccR = 0.03;
	} else if ( pat > 25.5 && pat < 26.5 ) {
		col = base; metal = 1.0; rough = 0.08 + crNoise( lp * 60.0 ) * 0.05;
	} else if ( pat > 26.5 && pat < 27.5 ) {
		let br = crNoise( vec3f( lp.x * 900.0, lp.y * 30.0, lp.z * 30.0 ) );
		col = base * ( 0.9 + br * 0.15 ); metal = 1.0; rough = 0.3 + br * 0.12;
	} else if ( pat > 27.5 && pat < 28.5 ) {
		let sc = crFbm( lp * 90.0 );
		col = base * mix( 0.85, 1.1, sc ); rough = clamp( 0.75 + ( sc - 0.5 ) * 0.2, 0.55, 1.0 );
		h = sc * 0.0003;
	} else if ( pat > 28.5 && pat < 29.5 ) {
		// a lit multifunction display: bars and a big readout
		let g = step( 0.5, fract( lp.x * 60.0 ) ) * step( 0.3, fract( lp.z * 40.0 ) );
		emis = vec3f( 0.25, 0.7, 1.0 ) * ( 0.4 + g * 0.6 ) * 1.2;
		col = vec3f( 0.01 ); rough = 0.1; cc = 1.0; ccR = 0.02;
	} else if ( pat > 29.5 && pat < 30.5 ) {
		// a mirrored visor: dark, metallic and glossy
		col = vec3f( 0.04, 0.06, 0.09 ) + base * 0.15; metal = 0.85; rough = 0.06; cc = 1.0; ccR = 0.02;
	} else if ( pat > 30.5 && pat < 31.5 ) {
		// nylon / neoprene: fine weave, soft
		let w = sin( lp.x * 1400.0 ) * sin( lp.y * 1400.0 + lp.z * 1400.0 );
		let aa = 1.0 - smoothstep( 0.002, 0.006, fwidth( lp.x + lp.y ) );
		col = col * ( 0.95 + w * 0.05 * aa );
		rough = 0.8;
	} else if ( pat > 31.5 && pat < 32.5 ) {
		// engine cowling: the primary colour (or tint) in a deep gloss
		cc = 1.0; ccR = 0.03; rough = 0.2;
	} else if ( pat > 32.5 && pat < 33.5 ) {
		// chequered banner (the start / finish arch): squares in the uv (m)
		let q = floor( in.uv * 2.2 );
		let ch = f32( ( i32( q.x ) + i32( q.y ) ) & 1 );
		col = mix( vec3f( 0.92 ), vec3f( 0.015 ), ch );
		rough = 0.7;
	} else if ( pat > 33.5 && pat < 34.5 ) {
		// inflatable PVC: a soft sheen, seams every 0.5 m round
		let seam = 1.0 - smoothstep( 0.0, 0.02, abs( fract( in.uv.x * 2.0 ) - 0.5 ) - 0.47 );
		col = col * ( 1.0 - seam * 0.25 );
		rough = 0.35; cc = 0.6; ccR = 0.2;
	} else if ( pat > 34.5 && pat < 35.5 ) {
		// a lamp lens: lit in its own colour
		emis = col * 6.0;
		col = col * 0.4; rough = 0.08; cc = 1.0; ccR = 0.02;
	} else if ( pat > 35.5 && pat < 36.5 ) {
		// varnished planked deck: planks along the boat, pale caulked seams, grain and plank-to-plank tone
		let pw = 0.105;
		let id = floor( lp.x / pw + 0.5 );
		let f = abs( fract( lp.x / pw + 0.5 ) - 0.5 ) * pw;
		let aw = fwidth( lp.x ) + 1e-5;
		let seam = 1.0 - smoothstep( 0.004 - aw, 0.004 + aw, f );
		let tone = 0.82 + 0.32 * crHash( vec3f( id, 3.1, 7.7 ) );
		let g = crFbm( vec3f( lp.x * 70.0 + id * 5.3, lp.y * 70.0, lp.z * 3.5 ) );
		let streak = 0.5 + 0.5 * sin( ( lp.x * 220.0 + g * 9.0 ) );
		col = base * tone * ( 0.72 + 0.28 * g + 0.12 * streak );
		col = mix( col, vec3f( 0.78, 0.74, 0.66 ), seam );
		rough = 0.32; cc = 1.0; ccR = 0.025;
	} else if ( pat > 36.5 && pat < 37.5 ) {
		// figured (burl) mahogany under deep varnish: swirling figure, dark
		let g = crFbm( lp * vec3f( 7.0, 9.0, 2.2 ) );
		let fig = 0.5 + 0.5 * sin( g * 34.0 + crNoise( lp * 21.0 ) * 3.0 );
		col = base * ( 0.62 + 0.55 * fig * fig );
		rough = 0.25; cc = 1.0; ccR = 0.015;
	} else if ( pat > 37.5 && pat < 38.5 ) {
		// foam deck pad (EVA): 0.9 m panels with brushed grooves, a piping of the secondary colour round
		// each panel, a little darker where the panels butt together
		let q = vec2f( lp.x, lp.z ) * 1.1;
		let cell = abs( fract( q ) - 0.5 );
		let e = max( cell.x, cell.y );
		let aw = fwidth( e ) + 1e-5;
		let piping = smoothstep( 0.472 - aw, 0.472 + aw, e ) * ( 1.0 - smoothstep( 0.486 - aw, 0.486 + aw, e ) );
		let seam = smoothstep( 0.49 - aw, 0.49 + aw, e );
		let gq = ( lp.x + lp.z ) * 260.0;
		let aa = 1.0 - smoothstep( 0.3, 1.2, fwidth( gq ) );
		let groove = 0.5 + 0.5 * sin( gq );
		col = col * ( 0.88 + 0.16 * groove * aa ) * ( 1.0 - seam * 0.5 );
		col = mix( col, mat.colB, piping );
		h = groove * aa * 0.0003 - seam * 0.0015;
		rough = 0.88;
	}
	// the HD detail layer on the painted shell (topsides, deck, bottom, cowls)
	if ( dot( mat.hd, vec4f( 1.0 ) ) + mat.hdB.x > 0.001 && ( ( pat > 19.5 && pat < 22.5 ) || ( pat > 31.5 && pat < 32.5 ) ) ) {
		${ HD_WGSL }
	}
	// metal flake on the painted parts
	if ( mat.style.y > 0.01 && ( ( pat > 19.5 && pat < 22.5 ) || pat > 31.5 ) ) {
		let fk = crNoise( lp * 520.0 );
		let spark = pow( fk, 6.0 ) * mat.style.y;
		metal = mix( metal, 0.9, mat.style.y * 0.6 );
		rough = mix( rough, 0.25, mat.style.y * 0.5 );
		col = col * ( 0.85 + spark * 2.5 );
	}
	// the sponsor's decal on the topsides, aft: their colour in a rounded panel with a white chevron
	if ( mat.spon.w > 0.5 && ( ( pat > 19.5 && pat < 20.5 ) || ( pat > 36.5 && pat < 37.5 ) ) ) {
		let L2 = mat.dims.x;
		let hd = ( lp.y - mat.dims.y ) / max( mat.dims.z - mat.dims.y, 0.01 );
		let q = vec2f( ( lp.z + L2 * 0.27 ) / ( L2 * 0.085 ), ( hd - 0.46 ) / 0.24 );
		let bx = length( max( abs( q ) - vec2f( 0.75, 0.55 ), vec2f( 0.0 ) ) ) - 0.25;
		let inside = crFill( bx );
		let edge = crFill( abs( bx + 0.06 ) - 0.04 );
		let chev = crFill( abs( abs( q.y ) * 0.9 + q.x * sign( lp.x + 1e-4 ) - 0.15 ) - 0.16 ) * crFill( abs( q.y ) - 0.5 );
		col = mix( col, mat.spon.rgb, inside );
		col = mix( col, vec3f( 0.95 ), max( edge, chev ) * inside );
		rough = mix( rough, 0.2, inside );
		cc = max( cc, inside );
	}
	// wet near the waterline (the hull's outside): darker and glossier, ragged where the spray dries
	if ( ( pat > 19.5 && pat < 22.5 ) || ( pat > 36.5 && pat < 37.5 ) ) {
		let wl = 0.18 + 0.14 * crNoise( vec3f( lp.z * 3.0, 0.0, lp.x * 3.0 ) );
		let wet = 1.0 - smoothstep( wl * 0.4, wl, lp.y );
		col = col * mix( 1.0, 0.78, wet );
		rough = mix( rough, 0.06, wet );
		cc = max( cc, wet * 0.8 );
	}
	s.albedo = col;
	s.roughness = rough;
	s.metalness = metal;
	s.clearcoat = cc;
	s.clearcoatRoughness = ccR;
	s.emissive = emis;
	if ( h != 0.0 ) { s.normal = crBump( P, s.normal, h ); }
`;
	return m;

}

// tinted, slightly hazy windshield / canopy glass
export function createCraftGlass( tint = 0x6f8288, opacity = 0.32 ) {

	const m = physical( {
		color: tint, roughness: 0.04, metalness: 0, ior: 1.5,
		transparent: true, opacity, side: DoubleSide, depthWrite: false,
		velocityWeight: 0,
	} );
	m.name = 'craftGlass';
	m.surface = /* wgsl */`
	s.alpha = mat.opacity;
	s.roughness = 0.03;
`;
	m.output = /* wgsl */`
	r.velocity = vec4f( 0.0 );
`;
	m.underwaterLighting = 'lite';
	return m;

}

// A livery: { a, b, c, d (hex or [r,g,b] sRGB), style, flake, number, gloss }
export function applyLivery( material, lv, dims ) {

	const set = ( u, v ) => {

		if ( Array.isArray( v ) ) material.uniforms[ u ].value.setRGB( v[ 0 ], v[ 1 ], v[ 2 ] );
		else material.uniforms[ u ].value.set( v );

	};

	set( 'colA', lv.a ?? 0xc81010 );
	set( 'colB', lv.b ?? 0xf0f0f0 );
	set( 'colC', lv.c ?? 0x101010 );
	set( 'colD', lv.d ?? 0x0c0c10 );
	material.uniforms.style.value.set( lv.style ?? 1, lv.flake ?? 0, lv.number ?? 0, lv.gloss ?? 1 );
	if ( dims ) {

		material.uniforms.dims.value.set( dims.length, dims.chineY, dims.sheerY );
		material.uniforms.num.value.set( dims.numH, dims.numZ, dims.numY );
		applyHD( material, dims.hd );

	}

}

// the HD detail layer: { seams, wear, grime, pearl, shading, fasteners, panel } (null = off)
export function applyHD( material, hd ) {

	if ( ! hd ) {

		material.uniforms.hd.value.set( 0, 0, 0, 0 );
		material.uniforms.hdB.value.set( 0, 0, 1.2, 0 );
		return;

	}

	const o = { ...HD_DEFAULTS, ...hd };
	material.uniforms.hd.value.set( o.seams, o.wear, o.grime, o.pearl );
	material.uniforms.hdB.value.set( o.shading, o.fasteners, o.panel, 0 );

}

// the sponsor's decal (hex colour, or null for none)
export function applySponsorDecal( material, color ) {

	const u = material.uniforms.spon.value;
	if ( color == null ) {

		u.w = 0;
		return;

	}

	const c = new Color();
	c.set( color );
	u.set( c.r, c.g, c.b, 1 );

}
