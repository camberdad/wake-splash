import { Group, Mesh, InstancedMesh, Matrix4, Quaternion, Vector3, Euler, DynamicDrawUsage, TorusGeometry } from '../engine/index.js';
import { GeoKit, cylinder, sphere, box, mat4 } from '../world/boat/GeoKit.js';
import { tube, superLoft, mirrorX, healCentreline } from './craft/Loft.js';
import { standard } from '../materials/Materials.js';
import { createCraftMaterial, applyLivery, PAT } from './craft/CraftMaterial.js';

// The course on the water: inflatable race marks at every gate (red to port, yellow to starboard), the
// inflatable start / finish arch with its chequered banner, and beacons over the next gate. The marks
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
		// beacons over the next gate (a light on a mast above each mark)
		const bm = standard( { color: 0x000000, emissive: 0x3dffb0, emissiveIntensity: 40 } );
		const bg = sphere( 0.22, 12, 8 );
		this.beacons = [ new Mesh( bg, bm ), new Mesh( bg, bm ) ];
		for ( const b of this.beacons ) {

			b.visible = false;
			this.group.add( b );

		}

		this.slot = query ? query.allocate( 'courseMarks', Q_SLOTS ) : - 1;
		this.slotOwner = new Int32Array( Q_SLOTS ).fill( - 1 );
		this.heights = new Float32Array( MAX_GATES * 2 );
		this.path = null;
		this.time = 0;
		this.next = - 1;
		this.group.visible = false;

	}

	show( path ) {

		this.path = path;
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

	setNext( i ) {

		this.next = i;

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
		for ( const a of this.arches ) a.position.y = - 0.05 + Math.sin( this.time * 1.1 ) * 0.04;

	}

}

void superLoft; void mirrorX; void healCentreline;
