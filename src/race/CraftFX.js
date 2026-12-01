import { Vector3 } from '../engine/index.js';
import { SPRAY } from '../fx/Spray.js';

// Spray from the race craft, into Water Wars' shared GPU spray pool:
//   rooster tail   the jet pump / surface prop throwing a plume up and astern (a hydroplane's is huge)
//   chine sheets   the spray rails peeling sheets of water off to the sides on the plane
//   wash           white water churned behind the transom
//   landing        a burst when a hull lands from a jump
// The pool takes 32 emit requests a frame and the player's hull spray uses its share (BoatSpray), so each
// frame this hands out a small budget, nearest craft first.

const _p = new Vector3(), _v = new Vector3(), _f = new Vector3(), _s = new Vector3(), _u = new Vector3();
const OPT_R = { spread: 0.35, jitter: 0.15, life: 1.4, sizeJitter: 0.6 };
const OPT_M = { spread: 0.5, jitter: 0.4, life: 2.2, sizeJitter: 0.6 };
const OPT_S = { spread: 0.6, jitter: 0.1, life: 0.9, sizeJitter: 0.5 };
const OPT_L = { spread: 1.2, jitter: 0.6, life: 1.5, sizeJitter: 0.7 };

export class CraftFX {

	constructor( spray ) {

		this.spray = spray;
		this.budget = 0;
		this.t = 0;

	}

	begin( dt ) {

		this.t += dt;
		// what the pool has left this frame, minus a reserve for the player's hull spray / the surf
		this.budget = Math.max( 0, 32 - ( this.spray.nReq || 0 ) - 10 );
		this.dt = dt;

	}

	_emit( p, v, n, size, kind, opts ) {

		if ( this.budget <= 0 || n < 1 ) return;
		this.budget --;
		this.spray.emit( p, v, n, size, kind, opts );

	}

	// c: { pos (craft origin, world), quat, vel, speed (m/s fwd), def, anchors, airborne, throttle, dist (to the camera), lines }
	craft( c ) {

		if ( ! this.spray || this.budget <= 0 ) return;
		const dt = this.dt;
		const u = c.speed;
		if ( u < 2 && ! c.landing ) return;
		const fwd = _f.set( 0, 0, 1 ).applyQuaternion( c.quat );
		const side = _s.set( 1, 0, 0 ).applyQuaternion( c.quat );
		const far = c.dist > 140 ? 0.35 : c.dist > 60 ? 0.7 : 1;
		const def = c.def;
		const hydro = def.build === 'hydro';
		const jet = def.propulsion === 'jet';
		// ---- rooster tail: only while the drive is in the water and pushing
		if ( ! c.airborne && u > 4 ) {

			const thr = Math.max( 0.25, c.throttle );
			const roots = c.anchors.roosters || [ c.anchors.rooster ];
			for ( const r of roots ) {

				_p.copy( r ).applyQuaternion( c.quat ).add( c.pos );
				const up = hydro ? 9 + u * 0.22 : jet ? 2.2 + u * 0.12 : 1.4 + u * 0.08;
				const back = hydro ? 0.35 : jet ? 0.42 : 0.25;
				_v.copy( c.vel ).multiplyScalar( 0.35 ).addScaledVector( fwd, - u * back ).add( _u.set( 0, up * thr, 0 ) );
				const n = ( hydro ? 260 : jet ? 70 : 40 ) * far * thr * Math.min( 1, u / 15 ) * dt * 60;
				this._emit( _p, _v, n, hydro ? 0.07 : 0.035, SPRAY.SPRAY, OPT_R );
				if ( far > 0.5 && ( hydro || u > 12 ) ) this._emit( _p, _v.multiplyScalar( 0.8 ), n * 0.5, hydro ? 0.1 : 0.05, SPRAY.MIST, OPT_M );

			}

		}

		// ---- chine sheets off both sides, from where the hull meets the water on the plane
		if ( ! c.airborne && u > 7 && far > 0.5 ) {

			const L = c.lines ? c.lines.length : 3.3;
			const z = c.lines ? c.lines.zAt( jet ? 0.45 : 0.4 ) : 0;
			for ( const sgn of [ 1, - 1 ] ) {

				// alternate sides frame to frame to stay in budget
				if ( ( Math.floor( this.t * 60 ) + ( sgn > 0 ? 0 : 1 ) ) % 2 ) continue;
				const hb = c.lines ? c.lines.halfBeamAt( z ) + 0.05 : 0.5;
				_p.set( sgn * hb, 0.05, z ).applyQuaternion( c.quat ).add( c.pos );
				_v.copy( c.vel ).multiplyScalar( 0.55 ).addScaledVector( side, sgn * ( 1.5 + u * 0.12 ) ).add( _u.set( 0, 0.8 + u * 0.05, 0 ) );
				this._emit( _p, _v, ( 18 + u * 1.2 ) * Math.min( 1.5, L / 3.3 ) * dt * 60, 0.025, SPRAY.SHEET, OPT_S );

			}

		}

		// ---- landing burst
		if ( c.landing > 0.1 ) {

			const L = c.lines ? c.lines.length : 3.3;
			for ( const zf of [ 0.15, - 0.25 ] ) {

				_p.set( 0, 0, zf * L ).applyQuaternion( c.quat ).add( c.pos );
				_v.copy( c.vel ).multiplyScalar( 0.4 ).add( _u.set( 0, 2.5 + c.landing * 4, 0 ) );
				this._emit( _p, _v, 120 * c.landing * Math.min( 2, L / 3.3 ), 0.05, SPRAY.SPRAY, OPT_L );

			}

		}

	}

}
