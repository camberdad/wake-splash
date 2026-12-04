import { Vector3 } from '../engine/index.js';
import { SPRAY } from '../fx/Spray.js';

// Spray from the race craft, into Water Wars' shared GPU spray pool (particles are expanded, simulated
// and drawn on the GPU: one instanced draw for the whole pool; drops that fall back leave foam on the
// water). Two families, kept apart:
//
//   continuous   what a planing hull throws all the time, light and steady:
//                  rooster tail  the jet pump / surface prop throwing a plume up and astern
//                  chine sheets  the spray rails peeling thin sheets of water off to the sides: emitted along
//                                a stretch of the chine, so they come off as a wide soft curtain
//                  carve spray   in a hard turn the outside chine digs in and throws a wall of water and
//                                streaking drops outward, by the lateral g (speed x yaw rate)
//   impact       short, heavy bursts driven by how hard the hull meets the water:
//                  wave impact   the bow burying into an oncoming crest (the hull's immersion rising fast)
//                  landing       a hull coming down from a jump (its vertical speed at touchdown)
//                Each scales with the impact speed and the hull's size: a 0.3 m chop barely sprays, a 3 m
//                drop throws a wall of white water.
//
// Cost: the pool takes 32 emit requests a frame (the player's own hull spray, Water Wars' BoatSpray, has
// its share), and this keeps a particle cap per frame across every craft; continuous spray thins out with
// distance (nearest craft first, none past 260 m), impacts always get their share first.

const _p = new Vector3(), _v = new Vector3(), _f = new Vector3(), _s = new Vector3(), _u = new Vector3();
const OPT_R = { spread: 0.35, jitter: 0.15, life: 1.3, sizeJitter: 0.6 };
const OPT_M = { spread: 0.5, jitter: 0.4, life: 2.0, sizeJitter: 0.6 };
const OPT_S = { spread: 0.6, jitter: 0.1, life: 0.8, sizeJitter: 0.5 };
const OPT_I = { spread: 1.1, jitter: 0.5, life: 1.4, sizeJitter: 0.7 };
const OPT_D = { spread: 1.4, jitter: 0.7, life: 1.6, sizeJitter: 0.8 };
const OPT_C = { spread: 0.7, jitter: 0.12, life: 1.1, sizeJitter: 0.6, to: null };
const OPT_CS = { spread: 0.5, jitter: 0.08, life: 0.9, sizeJitter: 0.5, to: null };
const _t = new Vector3();
const CAP = 700; // particles a frame, all craft

export class CraftFX {

	constructor( spray ) {

		this.spray = spray;
		this.budget = 0;
		this.left = CAP;
		this.t = 0;

	}

	begin( dt ) {

		this.t += dt;
		// what the pool has left this frame, minus a reserve for the player's hull spray / the surf
		this.budget = Math.max( 0, 32 - ( this.spray.nReq || 0 ) - 10 );
		this.left = CAP * Math.min( 1, dt * 60 );
		this.dt = dt;

	}

	_emit( p, v, n, size, kind, opts ) {

		n = Math.min( n, this.left );
		if ( this.budget <= 0 || n < 1 ) return;
		this.budget --;
		this.left -= n;
		this.spray.emit( p, v, n, size, kind, opts );

	}

	// c: { pos (craft origin, world), quat, vel, speed (m/s fwd), def, anchors, airborne, throttle, dist (to the
	// camera), lines, landing (0..1: touchdown speed), impact (0..1: the bow burying into a wave), yawRate (rad/s,
	// + turning to port) }
	craft( c ) {

		if ( ! this.spray || this.budget <= 0 ) return;
		const u = c.speed;
		const L = c.lines ? c.lines.length : 3.3;
		const size = Math.min( 2.2, Math.sqrt( L / 3.3 ) );
		const fwd = _f.set( 0, 0, 1 ).applyQuaternion( c.quat );
		const side = _s.set( 1, 0, 0 ).applyQuaternion( c.quat );
		// ---- impacts first (they're rare and they matter)
		if ( c.landing > 0.08 ) this.landing( c, L, size );
		if ( c.impact > 0.1 && ! c.airborne ) this.waveImpact( c, L, size, fwd, side );
		if ( u < 2 || c.dist > 260 ) return;
		const dt = this.dt;
		const far = c.dist > 140 ? 0.3 : c.dist > 60 ? 0.65 : 1;
		const def = c.def;
		// a surface drive / flatty throws a tall plume (def.rooster 'big')
		const hydro = def.build === 'hydro' || def.rooster === 'big';
		const jet = def.propulsion === 'jet';
		// ---- rooster tail: only while the drive is in the water and pushing
		if ( ! c.airborne && u > 4 ) {

			// the plume stands up with the throttle (the drive's thrust) and leans back with the speed
			const thr = 0.2 + 0.8 * Math.pow( Math.max( 0, Math.min( 1, c.throttle ) ), 0.7 );
			const roots = c.anchors.roosters || [ c.anchors.rooster ];
			for ( const r of roots ) {

				_p.copy( r ).applyQuaternion( c.quat ).add( c.pos );
				const up = hydro ? 9 + u * 0.22 : jet ? 2.2 + u * 0.12 : 1.4 + u * 0.08;
				const back = hydro ? 0.35 : jet ? 0.42 : 0.25;
				_v.copy( c.vel ).multiplyScalar( 0.35 ).addScaledVector( fwd, - u * back ).add( _u.set( 0, up * thr, 0 ) );
				const n = ( hydro ? 140 : jet ? 30 : 18 ) * far * thr * Math.min( 1, u / 15 ) * dt * 60;
				this._emit( _p, _v, n, hydro ? 0.07 : 0.035, SPRAY.SPRAY, OPT_R );
				if ( far > 0.6 && ( hydro || u > 12 ) ) this._emit( _p, _v.multiplyScalar( 0.8 ), n * 0.4, hydro ? 0.1 : 0.05, SPRAY.MIST, OPT_M );
				// the drops flung highest out of the plume, streaking (near craft, hard on the throttle)
				if ( far === 1 && thr > 0.7 ) this._emit( _p, _v.set( 0, up * thr * 1.25, 0 ).add( c.vel ).addScaledVector( fwd, - u * back * 1.2 ), n * 0.3, 0.004, SPRAY.DROPLET, OPT_R );

			}

		}

		// ---- carve spray: the outside chine in a hard turn (the hull skids out over it and throws a wall of
		// water and long streaking drops outward and up)
		const g = Math.abs( c.yawRate || 0 ) * u / 9.81;
		if ( ! c.airborne && u > 6 && g > 0.35 && far > 0.3 ) {

			const out = ( c.yawRate > 0 ) ? - 1 : 1; // turning to port (+x) throws to starboard
			const k = Math.min( 1, ( g - 0.35 ) / 1.2 );
			const za = c.lines ? c.lines.zAt( 0.5 ) : 0.3, zb = c.lines ? c.lines.zAt( 0.18 ) : - 0.6;
			const ha = c.lines ? c.lines.halfBeamAt( za ) + 0.06 : 0.5, hbb = c.lines ? c.lines.halfBeamAt( zb ) + 0.06 : 0.5;
			_p.set( out * ha, 0.06, za ).applyQuaternion( c.quat ).add( c.pos );
			_t.set( out * hbb, 0.04, zb ).applyQuaternion( c.quat ).add( c.pos );
			_v.copy( c.vel ).multiplyScalar( 0.45 ).addScaledVector( side, out * ( 2.5 + u * 0.22 * k ) ).add( _u.set( 0, 1.5 + u * 0.12 * k, 0 ) );
			OPT_C.to = _t;
			this._emit( _p, _v, ( 20 + u * 1.2 ) * k * size * far * dt * 60, 0.045 * size, SPRAY.SHEET, OPT_C );
			this._emit( _p, _v.multiplyScalar( 1.15 ), ( 14 + u * 0.8 ) * k * size * far * dt * 60, 0.005, SPRAY.DROPLET, OPT_C );
			if ( k > 0.4 && far === 1 ) this._emit( _t, _v.multiplyScalar( 0.6 ), 18 * k * size * dt * 60, 0.07 * size, SPRAY.MIST, OPT_M );

		}

		// ---- chine sheets off both sides, from where the hull meets the water on the plane (sides alternate
		// frame to frame; only the near craft)
		if ( ! c.airborne && u > 7 && far > 0.6 ) {

			const z = c.lines ? c.lines.zAt( jet ? 0.45 : 0.4 ) : 0, z2 = c.lines ? c.lines.zAt( jet ? 0.3 : 0.22 ) : - 0.5;
			const sgn = Math.floor( this.t * 60 ) % 2 ? 1 : - 1;
			const hb = c.lines ? c.lines.halfBeamAt( z ) + 0.05 : 0.5, hb2 = c.lines ? c.lines.halfBeamAt( z2 ) + 0.05 : 0.5;
			_p.set( sgn * hb, 0.05, z ).applyQuaternion( c.quat ).add( c.pos );
			_t.set( sgn * hb2, 0.03, z2 ).applyQuaternion( c.quat ).add( c.pos );
			_v.copy( c.vel ).multiplyScalar( 0.55 ).addScaledVector( side, sgn * ( 1.5 + u * 0.12 ) ).add( _u.set( 0, 0.8 + u * 0.05, 0 ) );
			OPT_CS.to = _t;
			this._emit( _p, _v, ( 8 + u * 0.5 ) * size * dt * 60, 0.03, SPRAY.SHEET, OPT_CS );

		}

	}

	// a hull coming down from a jump: white water thrown out both sides from its middle, a fan of drops,
	// and (a hard one) mist that drifts
	landing( c, L, size ) {

		const s = c.landing;
		for ( const zf of [ 0.12, - 0.22 ] ) {

			_p.set( 0, 0, zf * L ).applyQuaternion( c.quat ).add( c.pos );
			_v.copy( c.vel ).multiplyScalar( 0.4 ).add( _u.set( 0, 2 + s * 5, 0 ) );
			this._emit( _p, _v, 60 * s * size, 0.05 * size, SPRAY.SPRAY, OPT_D );

		}

		_p.set( 0, 0, 0 ).applyQuaternion( c.quat ).add( c.pos );
		_v.copy( c.vel ).multiplyScalar( 0.3 ).add( _u.set( 0, 3 + s * 6, 0 ) );
		this._emit( _p, _v, 50 * s * size, 0.006, SPRAY.DROPLET, OPT_D );
		if ( s > 0.45 && c.dist < 120 ) this._emit( _p, _v.multiplyScalar( 0.7 ), 40 * s * size, 0.09 * size, SPRAY.MIST, OPT_M );

	}

	// the bow burying into a crest: a burst off both shoulders, up and out, carried on with the hull's speed
	waveImpact( c, L, size, fwd, side ) {

		const s = c.impact;
		const z = c.lines ? c.lines.zAt( 0.7 ) : L * 0.2;
		for ( const sgn of [ 1, - 1 ] ) {

			const hb = c.lines ? c.lines.halfBeamAt( z ) + 0.08 : 0.5;
			_p.set( sgn * hb, 0.1, z ).applyQuaternion( c.quat ).add( c.pos );
			_v.copy( c.vel ).multiplyScalar( 0.6 ).addScaledVector( side, sgn * ( 2 + 4 * s ) ).add( _u.set( 0, 2.5 + 5 * s, 0 ) );
			this._emit( _p, _v, 45 * s * size, 0.045 * size, SPRAY.SPRAY, OPT_I );
			// clear drops flung out ahead of the white water, streaking as they go
			this._emit( _p, _u.copy( _v ).multiplyScalar( 1.25 ), 30 * s * size, 0.005, SPRAY.DROPLET, OPT_D );

		}

		if ( s > 0.4 && c.dist < 100 ) {

			_p.set( 0, 0.3, z ).applyQuaternion( c.quat ).add( c.pos );
			_v.copy( c.vel ).multiplyScalar( 0.5 ).addScaledVector( fwd, 1 ).add( _u.set( 0, 4 + 4 * s, 0 ) );
			this._emit( _p, _v, 30 * s * size, 0.08 * size, SPRAY.MIST, OPT_M );

		}

	}

}
