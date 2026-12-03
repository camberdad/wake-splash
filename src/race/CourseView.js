import { Group, Mesh, InstancedMesh, Matrix4, Quaternion, Vector3, Euler, DynamicDrawUsage, TorusGeometry } from '../engine/index.js';
import { GeoKit, cylinder, sphere, box, mat4 } from '../world/boat/GeoKit.js';
import { tube, superLoft, mirrorX, healCentreline } from './craft/Loft.js';
import { standard } from '../materials/Materials.js';
import { Material } from '../engine/render/Material.js';
import { LAYERS } from '../engine/render/SceneRenderer.js';
import { Color } from '../engine/math/index.js';
import { createCraftMaterial, applyLivery, PAT } from './craft/CraftMaterial.js';

// The course on the water: inflatable race marks at every gate (red to port, yellow to starboard), the
// inflatable start / finish arch with its chequered banner, and the way on: beams of light rising from
// the next gate's marks (seen across the bay), chevrons over it running in the direction to pass through,
// and the same, fainter, over the gate after it (so a course that folds back on itself still reads). The marks
// float on the real waves near the camera (GPU water queries for the nearest few) and bob gently out
// of range.

const MAX_GATES = 64;
const Q_SLOTS = 20;
const _m = new Matrix4(), _q = new Quaternion(), _p = new Vector3(), _s = new Vector3( 1, 1, 1 ), _e = new Euler();

function buoyGeometry( color ) {

	const k = new GeoKit();
	// a tall inflatable column with a rounded top, a white band and a ballast skirt under the water
	k.add( 'b', cylinder( 0.55, 0.6, 1.6, 24, 1, true ).applyMatrix4( mat4( 0, 0.55, 0 ) ), { color, rough: 0.35, pattern: PAT.inflatable } );
	k.add( 'b', sphere( 0.55, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2 ).applyMatrix4( mat4( 0, 1.35, 0, 0, 0, 0, 1, 0.6, 1 ) ), { color, rough: 0.35, pattern: PAT.inflatable } );
	k.add( 'b', cylinder( 0.565, 0.57, 0.28, 24, 1, true ).applyMatrix4( mat4( 0, 0.95, 0 ) ), { color: 0xf4f4f4, rough: 0.4, pattern: PAT.inflatable } );
	k.add( 'b', cylinder( 0.7, 0.7, 0.18, 20 ).applyMatrix4( mat4( 0, - 0.2, 0 ) ), { color: 0x202224, rough: 0.6 } );
	return k.merged( 'b' );

}

// a glowing, unlit, see-through material for the guides (alpha-blended, not additive: added light
// vanishes against a bright sky or sunlit water) (beams fade up their height and at their edges;
// chevrons flash in turn, front to back, so they run the way to go)
export function glowMaterial( kind, color ) {

	const c = new Color( color );
	return new Material( {
		name: `courseGuide_${ kind }`,
		lit: false,
		transparent: true,
		blending: 'normal',
		depthWrite: false,
		side: 'double',
		uniforms: { tint: [ 'vec3f', c ], amp: [ 'f32', 1 ] },
		varyings: { vL: 'vec3f', vB: 'f32' },
		vertex: kind === 'beam' ? `o.vL = v.position; o.vB = 1.0;`
			// chevron k (0 back .. 2 front, by local z) lights as the wave passes it
			: `o.vL = v.position; let k = floor( v.position.z / ${ CHEV_GAP.toFixed( 2 ) } ); let w = fract( frame.time * 1.25 ) * 3.6 - 0.3; o.vB = 0.3 + 0.7 * clamp( 1.0 - abs( w - k ), 0.0, 1.0 );`,
		surface: kind === 'beam'
			? `let h = clamp( in.vs.vL.y, 0.0, 1.0 ); let e = pow( abs( dot( normalize( in.N ), normalize( in.V ) ) ), 1.4 );
	s.albedo = vec3f( 0.0 ); s.emissive = mat.tint; s.alpha = mat.amp * 0.75 * pow( 1.0 - h, 1.4 ) * ( 0.3 + 0.7 * e );`
			: `s.albedo = vec3f( 0.0 ); s.emissive = mat.tint * ( 0.5 + 0.7 * in.vs.vB ); s.alpha = mat.amp * ( 0.45 + 0.55 * in.vs.vB );`,
	} );

}

const CHEV_GAP = 2.8, CHEV_D = 2.3;
const BEAM_H = 30;

// three flat chevrons pointing +z (local): chevron k spans z k*CHEV_GAP .. + CHEV_D (its tip)
function chevronGeometry() {

	const k = new GeoKit();
	const W = 6.0, D = CHEV_D, T = 0.75; // span, depth of the V, arm width
	const arm = Math.hypot( W / 2, D );
	const ang = Math.atan2( W / 2, D );
	for ( let i = 0; i < 3; i ++ ) for ( const sd of [ 1, - 1 ] ) {

		const z = i * CHEV_GAP;
		k.add( 'c', box( T, 0.1, arm ).applyMatrix4( mat4( sd * W / 4, 0, z + D / 2, 0, - sd * ang, 0 ) ), { color: 0xffffff } );

	}

	return k.merged( 'c' );

}

function archGeometry( width ) {

	const k = new GeoKit();
	const H = 6.2, R = 0.55;
	// two towers on pontoons, and the arch: a half torus of tube over the line
	for ( const s of [ 1, - 1 ] ) {

		k.add( 'a', cylinder( R, R * 1.1, H, 20, 1, true ).applyMatrix4( mat4( s * width / 2, H / 2 - 0.3, 0 ) ), { color: 0xd81a1a, rough: 0.35, pattern: PAT.inflatable } );
		k.add( 'a', cylinder( 1.2, 1.2, 0.5, 20 ).applyMatrix4( mat4( s * width / 2, - 0.1, 0 ) ), { color: 0x1c1d20, rough: 0.6 } );

	}

	const top = new TorusGeometry( width / 2, R, 14, 40, Math.PI );
	k.add( 'a', top.applyMatrix4( mat4( 0, H - 0.3, 0 ) ), { color: 0xd81a1a, rough: 0.35, pattern: PAT.inflatable } );
	// the chequered banner hung under the arch
	const bw = width * 0.62, bh = 1.15;
	const banner = box( bw, bh, 0.06 ).applyMatrix4( mat4( 0, H + width * 0.18, 0 ) );
	k.add( 'a', banner, { color: 0xffffff, rough: 0.7, pattern: PAT.checker } );
	for ( const s of [ 1, - 1 ] ) for ( const g of tube( [ [ s * bw / 2, H + width * 0.18 + bh / 2, 0 ], [ s * bw / 2 * 1.1, H + width * 0.3, 0 ] ], 0.03, 5 ) ) k.add( 'a', g, { color: 0x202020, rough: 0.5 } );
	return k.merged( 'a' );

}

// the pit pontoon (endurance races): a yellow and black floating deck along the course, a fuel pump, tyre
// fenders on its outer edge and a tall mast with a chequered PIT flag (the deck's long side faces the course)
function pitGeometry() {

	const k = new GeoKit();
	const L = 16, W = 4.5;
	k.add( 'p', box( W, 0.55, L ).applyMatrix4( mat4( 0, 0.12, 0 ) ), { color: 0xffc21a, rough: 0.55 } );
	for ( const z of [ - L / 2 + 0.4, L / 2 - 0.4 ] ) k.add( 'p', box( W + 0.05, 0.6, 0.5 ).applyMatrix4( mat4( 0, 0.12, z ) ), { color: 0x16181b, rough: 0.6 } );
	for ( let z = - L / 2 + 2; z < L / 2 - 1; z += 3 ) k.add( 'p', cylinder( 0.38, 0.38, 0.5, 14 ).applyMatrix4( mat4( - W / 2 - 0.2, 0.15, z, Math.PI / 2, 0, 0 ) ), { color: 0x16181b, rough: 0.8 } );
	// the pump
	k.add( 'p', box( 0.9, 1.7, 0.7 ).applyMatrix4( mat4( W / 2 - 1, 1.25, 0 ) ), { color: 0xd81a1a, rough: 0.4 } );
	k.add( 'p', box( 0.92, 0.5, 0.72 ).applyMatrix4( mat4( W / 2 - 1, 1.9, 0 ) ), { color: 0xf4f5f6, rough: 0.4 } );
	for ( const g of tube( [ [ W / 2 - 1.45, 1.4, 0 ], [ W / 2 - 1.9, 0.9, 0.3 ], [ - W / 2 + 0.6, 0.5, 0.8 ] ], 0.05, 6 ) ) k.add( 'p', g, { color: 0x111111, rough: 0.6 } );
	// the mast and its flag
	k.add( 'p', cylinder( 0.08, 0.1, 8, 10 ).applyMatrix4( mat4( W / 2 - 0.4, 4.4, L / 2 - 1 ) ), { color: 0xdddddd, rough: 0.3, metal: 0.8 } );
	k.add( 'p', box( 0.05, 1.4, 2.4 ).applyMatrix4( mat4( W / 2 - 0.4, 7.6, L / 2 - 2.3 ) ), { color: 0xffffff, rough: 0.7, pattern: PAT.checker } );
	return k.merged( 'p' );

}

export class CourseView {

	constructor( { scene, query } ) {

		this.scene = scene;
		this.query = query;
		this.group = new Group();
		this.group.name = 'course';
		scene.add( this.group );
		this.material = createCraftMaterial( 'courseMarks' );
		applyLivery( this.material, { style: 0, gloss: 0.6, number: 0 } );
		this.red = new InstancedMesh( buoyGeometry( 0xe0261c ), this.material, MAX_GATES );
		this.yellow = new InstancedMesh( buoyGeometry( 0xffc21a ), this.material, MAX_GATES );
		for ( const m of [ this.red, this.yellow ] ) {

			m.frustumCulled = false;
			m.castShadow = true;
			m.receiveShadow = true;
			m.instanceMatrix.setUsage( DynamicDrawUsage );
			m.count = 0;
			this.group.add( m );

		}

		this.archGeo = new Map();
		this.arches = [];
		this.pit = new Mesh( pitGeometry(), this.material );
		this.pit.castShadow = true;
		this.pit.receiveShadow = true;
		this.pit.visible = false;
		this.group.add( this.pit );
		// a beam of light over the pit, so it can be found from across the course
		const pitBeam = glowMaterial( 'beam', new Color( 0xffc21a ).multiplyScalar( 14 ) );
		pitBeam.set( 'amp', 0.7 );
		this.pitBeam = new Mesh( cylinder( 0.6, 0.6, 1, 16, 1, true ).applyMatrix4( mat4( 0, 0.5, 0 ) ), pitBeam );
		this.pitBeam.visible = false;
		this.pitBeam.frustumCulled = false;
		this.pitBeam.layers.set( LAYERS.TRANSPARENT );
		this.group.add( this.pitBeam );
		// beacons over the next gate (a light on a mast above each mark)
		const bm = standard( { color: 0x000000, emissive: 0x3dffb0, emissiveIntensity: 40 } );
		const bg = sphere( 0.22, 12, 8 );
		this.beacons = [ new Mesh( bg, bm ), new Mesh( bg, bm ) ];
		for ( const b of this.beacons ) {

			b.visible = false;
			this.group.add( b );

		}

		// the guides: [ next gate, the one after ], each two beams and a set of chevrons
		const beamGeo = cylinder( 0.38, 0.38, 1, 16, 1, true ).applyMatrix4( mat4( 0, 0.5, 0 ) );
		const chevGeo = chevronGeometry();
		this.guides = [ [ 0x3dffb0, 22, 1 ], [ 0xbfe9ff, 9, 0.55 ] ].map( ( [ col, gain, amp ] ) => {

			const c = new Color( col ).multiplyScalar( gain );
			const beamMat = glowMaterial( 'beam', c ), chevMat = glowMaterial( 'chev', c );
			beamMat.set( 'amp', amp );
			chevMat.set( 'amp', amp );
			const beams = [ new Mesh( beamGeo, beamMat ), new Mesh( beamGeo, beamMat ) ];
			const chev = new Mesh( chevGeo, chevMat );
			for ( const m of [ ...beams, chev ] ) {

				m.visible = false;
				m.frustumCulled = false;
				m.castShadow = false;
				m.receiveShadow = false;
				m.layers.set( LAYERS.TRANSPARENT ); // drawn in the late pass, over the sky and the water
				this.group.add( m );

			}

			return { beams, chev };

		} );

		this.slot = query ? query.allocate( 'courseMarks', Q_SLOTS ) : - 1;
		this.slotOwner = new Int32Array( Q_SLOTS ).fill( - 1 );
		this.heights = new Float32Array( MAX_GATES * 2 );
		this.path = null;
		this.time = 0;
		this.next = - 1;
		this.after = - 1;
		this.group.visible = false;

	}

	// the pit pontoon at a CoursePath.pitBox (null: none)
	showPit( box ) {

		this.pitBox = box;
		this.pit.visible = this.pitBeam.visible = !! box;
		if ( ! box ) return;
		// the fendered long side toward the course (local -x is to starboard of the heading)
		this.pit.position.set( box.x, 0, box.z );
		this.pit.rotation.set( 0, box.yaw + ( box.side < 0 ? Math.PI : 0 ), 0 );
		this.pitBeam.position.set( box.x, 1, box.z );
		this.pitBeam.scale.set( 1, BEAM_H * 0.8, 1 );

	}

	show( path ) {

		this.path = path;
		if ( ! path ) this.showPit( null );
		for ( const a of this.arches ) this.group.remove( a );
		this.arches = [];
		const G = path ? path.gates.slice( 0, MAX_GATES ) : [];
		this.red.count = this.yellow.count = G.length;
		this.heights.fill( 0 );
		if ( path ) {

			const arch = ( g ) => {

				const w = g.width + 4;
				if ( ! this.archGeo.has( w ) ) this.archGeo.set( w, archGeometry( w ) );
				const m = new Mesh( this.archGeo.get( w ), this.material );
				m.castShadow = true;
				m.receiveShadow = true;
				m.position.set( g.x, 0, g.z );
				m.rotation.y = Math.atan2( g.tx, g.tz );
				this.group.add( m );
				this.arches.push( m );

			};

			arch( G[ 0 ] );
			const fin = G.find( ( g ) => g.kind === 'finish' );
			if ( fin ) arch( fin );

		}

		this.group.visible = !! path;
		this.update( 0, null );

	}

	// i: the next gate (-1: none); after: the gate after it (default the following one, -1: none)
	setNext( i, after ) {

		this.next = i;
		const G = this.path ? this.path.gates : null;
		if ( after !== undefined ) this.after = after;
		else if ( ! G || i < 0 ) this.after = - 1;
		else this.after = this.path.loop ? ( i + 1 ) % G.length : i + 1 < G.length ? i + 1 : - 1;

	}

	update( dt, camera ) {

		if ( ! this.path ) return;
		this.time += dt;
		const G = this.path.gates;
		const n = Math.min( G.length, MAX_GATES );
		const q = this.query;
		// read back last frame's heights for the marks that own a slot
		if ( q && q.cpuValid && this.slot >= 0 ) for ( let k = 0; k < Q_SLOTS; k ++ ) {

			const o = this.slotOwner[ k ];
			if ( o < 0 ) continue;
			const h = q.cpu[ ( this.slot + k ) * 4 ];
			if ( Number.isFinite( h ) ) this.heights[ o ] += ( h - this.heights[ o ] ) * Math.min( 1, dt * 8 );

		}

		// hand the slots to the marks nearest the camera
		if ( camera && q && this.slot >= 0 ) {

			const cx = camera.position.x, cz = camera.position.z;
			const order = [];
			for ( let i = 0; i < n; i ++ ) order.push( [ ( G[ i ].x - cx ) ** 2 + ( G[ i ].z - cz ) ** 2, i ] );
			order.sort( ( a, b ) => a[ 0 ] - b[ 0 ] );
			let k = 0;
			for ( const [ , i ] of order ) {

				for ( const side of [ 0, 1 ] ) {

					if ( k >= Q_SLOTS ) break;
					const p = side ? G[ i ].right : G[ i ].left;
					this.slotOwner[ k ] = i * 2 + side;
					q.setPoint( this.slot + k, p.x, p.z );
					k ++;

				}

			}

		}

		for ( let i = 0; i < n; i ++ ) {

			const g = G[ i ];
			for ( const side of [ 0, 1 ] ) {

				const p = side ? g.right : g.left;
				const idx = i * 2 + side;
				const bob = Math.sin( this.time * 1.3 + i * 1.7 + side ) * 0.06;
				const tilt = Math.sin( this.time * 0.9 + i * 2.1 + side * 1.3 ) * 0.08;
				_p.set( p.x, this.heights[ idx ] + bob - 0.25, p.z );
				_q.setFromEuler( _e.set( tilt, 0, tilt * 0.6 ) );
				_m.compose( _p, _q, _s );
				( side ? this.yellow : this.red ).setMatrixAt( i, _m );

			}

		}

		this.red.instanceMatrix.needsUpdate = true;
		this.yellow.instanceMatrix.needsUpdate = true;
		// beacons
		const ng = this.next >= 0 && this.next < n ? G[ this.next ] : null;
		this.beacons.forEach( ( b, side ) => {

			b.visible = !! ng;
			if ( ! ng ) return;
			const p = side ? ng.right : ng.left;
			const idx = this.next * 2 + side;
			const pulse = 1 + 0.25 * Math.sin( this.time * 7 );
			b.position.set( p.x, this.heights[ idx ] + 2.0, p.z );
			b.scale.setScalar( pulse );

		} );
		// the guides
		[ this.next, this.after ].forEach( ( gi, k ) => {

			const gd = this.guides[ k ];
			const g = gi >= 0 && gi < n ? G[ gi ] : null;
			for ( const m of [ ...gd.beams, gd.chev ] ) m.visible = !! g;
			if ( ! g ) return;
			gd.beams.forEach( ( m, side ) => {

				const p = side ? g.right : g.left;
				m.position.set( p.x, this.heights[ gi * 2 + side ] + 1.2, p.z );
				m.scale.set( 1, BEAM_H, 1 );

			} );
			// over the middle of the gate, along the way through it, tilted up toward the rider coming in
			const h = ( this.heights[ gi * 2 ] + this.heights[ gi * 2 + 1 ] ) / 2;
			const yaw = Math.atan2( g.tx, g.tz );
			gd.chev.rotation.set( - 0.85, yaw, 0, 'YXZ' );
			const back = CHEV_GAP + CHEV_D / 2; // the middle chevron over the gate
			gd.chev.position.set( g.x - g.tx * back, h + 4.8 + Math.sin( this.time * 2 ) * 0.15, g.z - g.tz * back );

		} );
		for ( const a of this.arches ) a.position.y = - 0.05 + Math.sin( this.time * 1.1 ) * 0.04;
		if ( this.pit.visible ) this.pit.position.y = - 0.1 + Math.sin( this.time * 0.9 + 1 ) * 0.05;

	}

}

void superLoft; void mirrorX; void healCentreline;
