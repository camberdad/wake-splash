import { Vector3, Matrix4, Quaternion } from '../../engine/index.js';
import { GeoKit, sphere, cylinder, roundedBox, mat4 } from '../../world/boat/GeoKit.js';
import { superLoft, tube, catmull } from './Loft.js';
import { PAT, TINT } from './CraftMaterial.js';

// The racers: a rider in a wetsuit, a team-coloured life vest and a full-face race helmet, posed on
// the craft with two-bone IK (hands on the grips / wheel, feet in the footwells / on the floor).
//
//   sit    straddling a sit-down ski's seat, leaning forward to the bars
//   stand  standing in a stand-up's tray, knees bent, crouched over the handle pole
//   drive  seated at a boat's helm, hands on the wheel
//
// Two geometries: the legs (fixed to the craft) and the upper body (torso, vest, head and arms),
// built around the hip so it can lean into turns and tuck at speed (CraftVisual).

const SUIT = 0x141518, SKIN = 0xc58c6b, GLOVE = 0x1b1c1f;

const _a = new Vector3(), _b = new Vector3(), _c = new Vector3(), _d = new Vector3();

// two-bone IK: from root toward target with bone lengths l1, l2, bending toward `pole`
function ik( root, target, l1, l2, pole ) {

	const dir = _a.subVectors( target, root );
	let d = dir.length();
	const reach = ( l1 + l2 ) * 0.999;
	if ( d > reach ) {

		dir.multiplyScalar( reach / d );
		d = reach;

	}

	const end = root.clone().add( dir );
	dir.normalize();
	// distance along the root->end line to the joint, and its offset off the line
	const a = ( l1 * l1 - l2 * l2 + d * d ) / ( 2 * d );
	const h = Math.sqrt( Math.max( 0, l1 * l1 - a * a ) );
	const p = _b.copy( pole ).sub( _c.copy( dir ).multiplyScalar( pole.dot( dir ) ) ).normalize();
	const joint = root.clone().addScaledVector( dir, a ).addScaledVector( p, h );
	return { joint, end };

}

// a tapered limb segment between two points
function limb( a, b, r0, r1, sides = 16 ) {

	const pts = [];
	for ( let i = 0; i <= 8; i ++ ) pts.push( a.clone().lerp( b, i / 8 ).toArray() );
	// a muscle's taper: fullest a third of the way down, not a cone
	return tube( pts, ( t ) => ( r0 + ( r1 - r0 ) * t ) * ( 1 + 0.12 * Math.sin( Math.PI * Math.min( 1, t * 1.3 ) ) ), sides, { capStart: true, capEnd: true } );

}

// a body of superellipse rings along an axis from p0 to p1: fn( t ) -> { a (side), b (front-back), n, off }
function blob( p0, p1, fn, rows = 16, cols = 18, side = new Vector3( 1, 0, 0 ) ) {

	const len = p0.distanceTo( p1 );
	const parts = superLoft( ( t ) => {

		const s = fn( t );
		return { z: t * len, cx: 0, cy: s.off || 0, a: s.a, b: s.b, n: s.n || 2.4 };

	}, { rows, cols, half: false } );
	// local frame: z along the axis, x toward `side`, y = z x x
	const z = new Vector3().subVectors( p1, p0 ).normalize();
	const x = side.clone().sub( z.clone().multiplyScalar( side.dot( z ) ) ).normalize();
	const y = new Vector3().crossVectors( z, x );
	// superLoft puts the section's a along x and b along y: here b is the front-back depth
	const m = new Matrix4().makeBasis( x, y, z ).setPosition( p0 );
	for ( const g of parts ) g.applyMatrix4( m );
	return parts;

}

export function buildRider( pose, craft ) {

	const A = craft.anchors;
	const upper = new GeoKit(), lower = new GeoKit();
	const U = ( g, o ) => {

		for ( const x of [].concat( g ) ) if ( x ) upper.add( 'r', x, o );

	};
	const Lw = ( g, o ) => {

		for ( const x of [].concat( g ) ) if ( x ) lower.add( 'r', x, o );

	};

	const SUITO = { color: SUIT, rough: 0.7, pattern: PAT.rubber };
	const VEST = { color: 0xffffff, rough: 0.75, pattern: PAT.fabric, anim: TINT.primary };
	const VEST2 = { color: 0xffffff, rough: 0.75, pattern: PAT.fabric, anim: TINT.secondary };

	// ---- the pose's key points (boat frame)
	let hip, lean, footL, footR, kneePole, gripL, gripR, elbowPole, sitting = true;
	const seat = A.seat || new Vector3( 0, 0.8, 0 );
	if ( pose === 'sit' ) {

		hip = seat.clone().add( new Vector3( 0, 0.07, - 0.06 ) );
		lean = 0.62; // rad from vertical, forward
		const fy = ( A.footY ?? seat.y - 0.35 ) + 0.06;
		footL = new Vector3( 0.27, fy, hip.z + 0.36 );
		footR = new Vector3( - 0.27, fy, hip.z + 0.36 );
		kneePole = new Vector3( 0.3, 0.6, 1 );
		[ gripL, gripR ] = A.grips;
		elbowPole = new Vector3( 0.6, - 0.6, - 0.3 );

	} else if ( pose === 'stand' ) {

		const fy = ( A.footY ?? 0.2 ) + 0.06;
		footL = new Vector3( 0.13, fy, seat.z + 0.18 );
		footR = new Vector3( - 0.13, fy, seat.z - 0.12 );
		hip = new Vector3( 0, fy + 0.72, seat.z - 0.1 );
		lean = 0.9;
		kneePole = new Vector3( 0.2, 0.2, 1 );
		[ gripL, gripR ] = A.grips;
		elbowPole = new Vector3( 0.5, - 0.8, - 0.2 );
		sitting = false;

	} else {

		// drive: seated, upright, hands at the wheel
		hip = seat.clone().add( new Vector3( 0, 0.1, - 0.04 ) );
		lean = 0.18;
		const fy = A.footY ?? hip.y - 0.45;
		footL = new Vector3( 0.14, fy + 0.04, hip.z + 0.62 );
		footR = new Vector3( - 0.14, fy + 0.04, hip.z + 0.6 );
		kneePole = new Vector3( 0.15, 1, 0.4 );
		const w = A.wheel || new Vector3( 0, hip.y + 0.32, hip.z + 0.5 );
		gripL = w.clone().add( new Vector3( 0.17, 0.02, 0 ) );
		gripR = w.clone().add( new Vector3( - 0.17, 0.02, 0 ) );
		elbowPole = new Vector3( 0.7, - 0.7, 0 );

	}

	// ---- legs (fixed)
	for ( const [ s, foot ] of [ [ 1, footL ], [ - 1, footR ] ] ) {

		const h = hip.clone().add( new Vector3( s * 0.1, - 0.02, 0 ) );
		const { joint: knee, end } = ik( h, foot, 0.44, 0.45, new Vector3( s * kneePole.x, kneePole.y, kneePole.z ) );
		Lw( limb( h, knee, 0.092, 0.064 ), SUITO );
		Lw( limb( knee, end, 0.062, 0.045 ), SUITO );
		// knee pad, boot
		Lw( sphere( 0.06, 12, 8 ).applyMatrix4( mat4( knee.x, knee.y, knee.z, 0, 0, 0, 1, 1, 1 ) ), { color: 0xffffff, rough: 0.6, pattern: PAT.fabric, anim: TINT.secondary } );
		const toe = end.clone().add( new Vector3( 0, - 0.02, sitting ? 0.12 : 0.13 ) );
		Lw( limb( end.clone().add( new Vector3( 0, - 0.03, - 0.04 ) ), toe, 0.05, 0.042 ), { color: GLOVE, rough: 0.8, pattern: PAT.rubber } );

	}

	// pelvis / seat of the pants
	Lw( blob( hip.clone().add( new Vector3( - 0.17, - 0.02, 0 ) ), hip.clone().add( new Vector3( 0.17, - 0.02, 0 ) ), ( t ) => {

		const k = Math.sin( Math.PI * ( 0.08 + 0.84 * t ) );
		return { a: 0.1 * k + 0.02, b: 0.09 * k + 0.02, n: 2.4 };

	}, 10, 14, new Vector3( 0, 1, 0 ) ), SUITO );

	// ---- upper body, around the hip (the pivot): built in the boat frame, then moved to hip-local
	const up = new Vector3( 0, Math.cos( lean ), Math.sin( lean ) );
	const neck = hip.clone().addScaledVector( up, 0.53 );
	const fwd = new Vector3( 0, - Math.sin( lean ), Math.cos( lean ) ); // the chest faces this way
	// torso: hips -> waist -> chest -> shoulders (a: half width, b: half depth)
	U( blob( hip.clone().addScaledVector( up, 0.02 ), neck, ( t ) => ( {
		a: 0.155 - 0.03 * Math.sin( t * Math.PI * 1.2 ) + 0.05 * Math.max( 0, t - 0.55 ) * 2,
		b: 0.1 + 0.015 * Math.sin( t * Math.PI ),
		n: 2.6,
	} ), 14, 18, new Vector3( 1, 0, 0 ) ), SUITO );
	// life vest over the chest: two-tone panels
	U( blob( hip.clone().addScaledVector( up, 0.12 ), hip.clone().addScaledVector( up, 0.5 ), ( t ) => ( {
		a: 0.19 + 0.02 * Math.sin( t * Math.PI ),
		b: 0.13 + 0.02 * Math.sin( t * Math.PI ),
		n: 3.2,
	} ), 10, 20, new Vector3( 1, 0, 0 ) ), VEST );
	for ( const k of [ 0.22, 0.36 ] ) {

		const c = hip.clone().addScaledVector( up, k );
		U( blob( c.clone().addScaledVector( up, - 0.018 ), c.clone().addScaledVector( up, 0.018 ), () => ( { a: 0.205, b: 0.145, n: 3.2 } ), 2, 20, new Vector3( 1, 0, 0 ) ), { color: 0x0b0b0c, rough: 0.6, pattern: PAT.fabric } );

	}

	U( blob( hip.clone().addScaledVector( up, 0.42 ), hip.clone().addScaledVector( up, 0.5 ), () => ( { a: 0.2, b: 0.14, n: 3.2 } ), 2, 20, new Vector3( 1, 0, 0 ) ), VEST2 );
	// neck and helmet
	const head = neck.clone().addScaledVector( up, 0.17 ).addScaledVector( fwd, 0.03 );
	U( limb( neck.clone().addScaledVector( up, - 0.03 ), head, 0.055, 0.05 ), { color: SKIN, rough: 0.6 } );
	const yaw = 0, pitch = - Math.max( 0, lean - 0.35 ) * 0.7; // eyes up the course
	const helmet = sphere( 0.145, 24, 16 ).applyMatrix4( new Matrix4().compose( head, new Quaternion().setFromAxisAngle( new Vector3( 1, 0, 0 ), pitch ), new Vector3( 1.0, 1.04, 1.12 ) ) );
	U( helmet, { color: 0xffffff, rough: 0.25, pattern: PAT.cowl, anim: TINT.secondary } );
	// helmet stripe and visor
	const hq = new Quaternion().setFromAxisAngle( new Vector3( 1, 0, 0 ), pitch );
	U( sphere( 0.148, 32, 4, 0, Math.PI * 2, Math.PI / 2 - 0.09, 0.18 ).applyMatrix4( new Matrix4().compose( head, hq.clone().multiply( new Quaternion().setFromAxisAngle( new Vector3( 0, 0, 1 ), Math.PI / 2 ) ), new Vector3( 1.0, 1.04, 1.12 ) ) ), { color: 0xffffff, rough: 0.25, pattern: PAT.cowl, anim: TINT.accent } );
	U( sphere( 0.152, 20, 10, - Math.PI * 0.32, Math.PI * 0.64, Math.PI * 0.36, Math.PI * 0.2 ).applyMatrix4( new Matrix4().compose( head, hq.clone().multiply( new Quaternion().setFromAxisAngle( new Vector3( 0, 1, 0 ), Math.PI / 2 ) ), new Vector3( 1.0, 1.04, 1.12 ) ) ), { color: 0x203040, rough: 0.05, metal: 1, pattern: PAT.visor } );
	// chin bar
	U( roundedBox( 0.16, 0.06, 0.08, 0.025, 2 ).applyMatrix4( new Matrix4().compose( head.clone().addScaledVector( fwd, 0.13 ).add( new Vector3( 0, - 0.08, 0 ) ), hq, new Vector3( 1, 1, 1 ) ) ), { color: 0x141414, rough: 0.4 } );
	void yaw;

	// arms: shoulders -> hands at the grips (IK), gloves
	for ( const [ s, grip ] of [ [ 1, gripL ], [ - 1, gripR ] ] ) {

		const sh = neck.clone().addScaledVector( up, - 0.07 ).add( new Vector3( s * 0.19, 0, 0 ) );
		U( sphere( 0.06, 12, 8 ).applyMatrix4( mat4( sh.x, sh.y, sh.z ) ), VEST );
		const { joint: elbow, end } = ik( sh, grip, 0.3, 0.29, new Vector3( s * elbowPole.x, elbowPole.y, elbowPole.z ) );
		U( limb( sh, elbow, 0.058, 0.047 ), SUITO );
		U( limb( elbow, end, 0.046, 0.036 ), SUITO );
		U( sphere( 0.045, 10, 8 ).applyMatrix4( mat4( end.x, end.y, end.z, 0, 0, 0, 1.1, 0.8, 1.2 ) ), { color: GLOVE, rough: 0.8, pattern: PAT.rubber } );

	}

	// the upper body in hip-local coordinates (the part pivots there)
	const g = upper.merged( 'r' );
	g.translate( - hip.x, - hip.y, - hip.z );
	return { upper: g, lower: lower.merged( 'r' ), hip: hip.clone(), lean };

}

void cylinder; void catmull; void _d;
