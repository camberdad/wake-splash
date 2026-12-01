import { Vector3, Quaternion, Euler, MathUtils } from '../engine/index.js';

// The race cameras:
//   chase   behind and above, following the course over ground with a little lag; the field of view
//           opens with speed, a landing shakes it; it never dips under the water
//   far     a longer, higher chase (the big boats)
//   hood    low on the bow, looking ahead (the craft pitches and rolls under you)
//   rider   the rider's eyes (helm eye), stabilised to the horizon like a head is
//   orbit   the showroom / menus: a slow turn round the craft
//   flyby   the pre-race shot: sweeping past the grid
// Mouse (pointer captured) looks around in the chase views; it eases back behind when let go.

export const CAM_MODES = [ 'chase', 'far', 'hood', 'rider' ];
const _v = new Vector3(), _t = new Vector3(), _f = new Vector3(), _q = new Quaternion(), _e = new Euler( 0, 0, 0, 'YXZ' );
const wrap = ( a ) => Math.atan2( Math.sin( a ), Math.cos( a ) );
const _turn = new Quaternion().setFromAxisAngle( new Vector3( 0, 1, 0 ), Math.PI );

export class RaceCamera {

	constructor( app ) {

		this.app = app;
		this.camera = app.camera;
		this.mode = 'chase';
		this.pos = new Vector3();
		this.look = new Vector3();
		this.yaw = 0; // chase yaw (radians, the direction the camera looks)
		this.lookYaw = 0; // mouse look offset
		this.lookPitch = 0;
		this.lookT = 0;
		this.shake = 0;
		this.init = false;
		this.baseFov = 62;
		this.orbitA = 0;
		this.fly = null;

	}

	cycle() {

		const i = CAM_MODES.indexOf( this.mode );
		this.mode = CAM_MODES[ ( i + 1 ) % CAM_MODES.length ];
		this.init = false;
		return this.mode;

	}

	kick( s ) {

		this.shake = Math.max( this.shake, s );

	}

	// the player's craft: ctl (CraftController), rig (CraftRig)
	update( dt, ctl, { lookBack = false, look = null, waterH = 0, mode = this.mode } = {} ) {

		const cam = this.camera;
		const L = ctl.lines ? ctl.lines.length : 3.3;
		const spd = ctl.velocity.length();
		const heading = ctl.getYaw();
		const course = spd > 3 ? Math.atan2( ctl.velocity.x, ctl.velocity.z ) : heading;
		// mouse look: offsets that ease back when the mouse is still
		if ( look && ( Math.abs( look.x ) + Math.abs( look.y ) ) > 0.01 ) {

			this.lookYaw = MathUtils.clamp( this.lookYaw - look.x * 0.003, - Math.PI, Math.PI );
			this.lookPitch = MathUtils.clamp( this.lookPitch + look.y * 0.002, - 0.3, 0.7 );
			this.lookT = 1.2;

		} else {

			this.lookT -= dt;
			if ( this.lookT < 0 ) {

				this.lookYaw *= Math.exp( - dt * 2.5 );
				this.lookPitch *= Math.exp( - dt * 2.5 );

			}

		}

		const fovWant = this.baseFov + Math.min( 16, spd * 0.28 ) * ( mode === 'hood' || mode === 'rider' ? 0.8 : 1 );
		cam.fov += ( fovWant - cam.fov ) * Math.min( 1, dt * 2 );
		this.shake = Math.max( 0, this.shake - dt * 2.2 );
		const sh = this.shake * this.shake;
		const t = performance.now() * 0.001;
		const jitter = _f.set( Math.sin( t * 41 ) * sh * 0.25, Math.sin( t * 37 + 1 ) * sh * 0.3, Math.sin( t * 29 + 2 ) * sh * 0.2 );

		if ( mode === 'chase' || mode === 'far' ) {

			// blend from the hull's heading (slow) to the course over ground (fast): a drift shows
			const target = spd > 6 ? course + wrap( heading - course ) * 0.35 : heading;
			if ( ! this.init ) {

				this.yaw = target;
				this.init = true;
				this.pos.copy( ctl.position );

			}

			this.yaw += wrap( target - this.yaw ) * Math.min( 1, dt * ( 3.0 + spd * 0.04 ) );
			const far = mode === 'far';
			const dist = ( far ? 2.4 : 1.55 ) * Math.max( 3.3, L ) + ( far ? 6 : 3.2 ) + spd * 0.04;
			const height = ( far ? 0.45 : 0.32 ) * dist * 0.62 + ( far ? 1.2 : 0.8 );
			const yaw = this.yaw + this.lookYaw + ( lookBack ? Math.PI : 0 );
			const pitch = this.lookPitch;
			// the point it looks at: over the craft (not the rocking hull: its place on the water) and ahead
			_t.set( ctl.position.x, ctl.position.y + 0.9 + L * 0.06, ctl.position.z );
			_t.x += Math.sin( heading ) * L * 0.4;
			_t.z += Math.cos( heading ) * L * 0.4;
			const back = Math.cos( pitch ) * dist, up = height + Math.sin( pitch ) * dist;
			_v.set( _t.x - Math.sin( yaw ) * back, _t.y + up * 0.85, _t.z - Math.cos( yaw ) * back );
			_v.y = Math.max( _v.y, waterH + 0.8 );
			// spring toward it (stiffer when fast, so it doesn't fall behind)
			const k = 1 - Math.exp( - dt * ( 7 + spd * 0.08 ) );
			this.pos.lerp( _v, k );
			// never inside the craft or under the water
			this.pos.y = Math.max( this.pos.y, waterH + 0.6 );
			cam.position.copy( this.pos ).add( jitter );
			this.look.copy( _t );
			cam.lookAt( this.look );

		} else if ( mode === 'hood' || mode === 'rider' ) {

			const rig = ctl.model;
			const local = mode === 'hood'
				? _v.set( 0, ( ctl.lines ? ctl.lines.sheerY( 0.8 ) : 0.6 ) + 0.55, ( ctl.lines ? ctl.lines.zAt( 0.55 ) : 0.5 ) )
				: _v.copy( rig.helmEye );
			ctl.toVisual( local, cam.position );
			cam.position.add( jitter );
			cam.position.y = Math.max( cam.position.y, waterH + 0.2 );
			// a head stays level with the horizon: follow the heading and half the pitch, little of the roll
			// (the craft's attitude, its pitch and roll damped, then turned to look along its bow: the camera looks
			// down its own -z)
			_e.setFromQuaternion( ctl.visualQuaternion, 'YXZ' );
			const yaw = _e.y + this.lookYaw + ( lookBack ? Math.PI : 0 );
			const pitch = _e.x * ( mode === 'hood' ? 0.9 : 0.5 ) - this.lookPitch * 0.5 + 0.05;
			const roll = _e.z * ( mode === 'hood' ? 0.85 : 0.3 );
			_q.setFromEuler( _e.set( pitch, yaw, roll, 'YXZ' ) );
			cam.quaternion.copy( _q ).multiply( _turn );
			this.init = false;

		}

		cam.updateProjectionMatrix();

	}

	// the showroom: a slow turn round a point (the craft at its berth), at a distance for its size
	orbit( dt, center, size, { speed = 0.12, height = 0.35, dist = null } = {} ) {

		const cam = this.camera;
		this.orbitA += dt * speed;
		const d = dist || Math.max( 6, size * 1.9 + 2.5 );
		_v.set( center.x + Math.sin( this.orbitA ) * d, center.y + d * height + 0.6, center.z + Math.cos( this.orbitA ) * d );
		if ( ! this.orbitInit ) {

			this.pos.copy( _v );
			this.orbitInit = true;

		}

		this.pos.lerp( _v, 1 - Math.exp( - dt * 3 ) );
		cam.position.copy( this.pos );
		cam.position.y = Math.max( cam.position.y, ( this.app.cameraWaterHeight ?? 0 ) + 0.8 );
		_t.set( center.x, center.y + size * 0.08 + 0.3, center.z );
		cam.lookAt( _t );
		cam.fov += ( 50 - cam.fov ) * Math.min( 1, dt * 3 );
		cam.updateProjectionMatrix();
		this.init = false;

	}

	// a sweeping shot along the grid before the start: from in front of the field, past it, to behind the player
	flyby( dt, t, a, b, look ) {

		const cam = this.camera;
		const k = MathUtils.smootherstep( t, 0, 1 );
		cam.position.lerpVectors( a, b, k );
		cam.position.y = Math.max( cam.position.y, ( this.app.cameraWaterHeight ?? 0 ) + 1 );
		cam.lookAt( look );
		cam.fov += ( 55 - cam.fov ) * Math.min( 1, dt * 3 );
		cam.updateProjectionMatrix();
		this.init = false;
		this.pos.copy( cam.position );

	}

}
