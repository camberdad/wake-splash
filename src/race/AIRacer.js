import { Vector3, Quaternion, Euler } from '../engine/index.js';
import { VEHICLES, MPH } from './Vehicles.js';
import { craftStats } from './Upgrades.js';
import { turnModel, yawLimit, cornerSpeed } from './Turning.js';
import { CraftVisual } from './craft/CraftFactory.js';
import { applyLivery } from './craft/CraftMaterial.js';

// An AI racer. It drives the same craft model as the player (same power, drag, launch and the same
// grip-limited cornering, from the craft's specs and upgrades: CraftController's numbers), on a
// kinematic body instead of the full rigid body:
//
//   * speed: accelerates with min( static thrust, P / u ) against the calibrated drag and the planing
//     hump; plans its speed for the corners ahead (v <= sqrt( a_lat / curvature ), braking to it in time)
//   * steering: pure pursuit of a point ahead on the racing line, with a lane offset to pass slower
//     craft, its yaw rate limited by the craft's turning (Turning.js, as the player's)
//   * the water: four GPU water probes (bow, stern, port, starboard) set its heave, pitch and roll; it
//     flies off a crest that falls away faster than gravity, and lands
//   * skill (0..1): how close to the craft's limits it drives, how late it brakes
//   * endurance races (ctx.endurance): it burns fuel as the player does and wears its engine; coming up
//     to the pit on a lap it can't finish the race (or the next lap) without fuel, it pulls over to the
//     pontoon, stops, fills up (longer for a less skilled crew) and rejoins
//
// The race (RaceGame) reads progress / lap / s and resolves contact with the player and the others.

const GRAV = 9.81;
const _q = new Quaternion(), _e = new Euler(), _v = new Vector3();
const wrap = ( a ) => Math.atan2( Math.sin( a ), Math.cos( a ) );

export class AIRacer {

	constructor( { scene, query, material, glass, index } ) {

		this.index = index;
		this.isPlayer = false;
		this.material = material;
		this.visual = new CraftVisual( { material, glass, name: 'ai' + index } );
		this.visual.group.visible = false;
		this.visual.group.position.set( 0, - 1000, 0 );
		scene.add( this.visual.group );
		this.query = query;
		this.slot = query ? query.allocate( 'ai' + index, 4 ) : - 1;
		this.h = new Float32Array( 4 );
		this.active = false;
		this.pos = new Vector3();
		this.vel = new Vector3();
		this.quaternion = new Quaternion();

	}

	setup( { id, upgrades, livery, name, number, skill, asset } ) {

		const def = this.def = VEHICLES[ id ];
		this.id = id;
		this.remote = false; // (an online player's craft: netReset after this)
		this.snaps = null;
		this.netId = null;
		this.gone = false;
		this.name = name;
		this.number = number;
		this.skill = skill;
		this.asset = asset;
		const st = this.stats = craftStats( id, upgrades );
		const L = this.length = asset.lines.length;
		this.beam = asset.lines.p.B;
		this.m = st.mass;
		const vmax = def.topSpeed * MPH;
		this.T0 = st.launch * st.mass * GRAV;
		this.humpK = def.type === 'boat' ? 0.16 : 0.12;
		this.cd = Math.max( 1, ( st.stockPower / vmax - this._base( vmax ) ) / ( vmax * vmax ) ) / ( st.dragMul || 1 );
		this.power = st.power;
		this.turn = turnModel( def, st );
		// the hull's side force per drift (CraftController's: the speed a turn scrubs off)
		const dl = ( def.type === 'boat' ? 0.16 : 0.13 ) * Math.sqrt( L / 3.3 );
		this.latK = 0.5 * 1025 * dl * L * 0.93 * 1.6 * def.grip * st.gripMul;
		this.visual.setAsset( asset );
		applyLivery( this.material, { ...livery, number }, asset.livery );
		this.visual.group.visible = true;
		this.active = true;
		this.boost = 0;
		this.bottle = st.bottle;
		this.drySide = 0;

	}

	_base( u ) {

		const Fn = u / Math.sqrt( GRAV * this.length );
		return this.m * GRAV * this.humpK * Math.exp( - ( ( ( Fn - 0.48 ) / 0.26 ) ** 2 ) ) + this.m * 0.008 * u + this.m * 0.15 * Math.min( u, 1 );

	}

	hide() {

		this.active = false;
		this.visual.group.visible = false;
		// (parked far below the world: its water mask follows it and must never cut the sea where it was)
		this.visual.group.position.set( 0, - 1000, 0 );
		this.visual.group.updateMatrixWorld( true );

	}

	place( slot, path ) {

		this.pos.set( slot.x, 0, slot.z );
		this.yaw = slot.yaw;
		this.u = 0;
		this.yawRate = 0;
		this.vy = 0;
		this.y = 0;
		this.pitch = 0; this.roll = 0; this.lean = 0;
		this.airborne = false;
		this.lane = path.project( slot.x, slot.z ).lat;
		this.laneTarget = this.lane;
		this.lap = 0;
		this.s = path.project( slot.x, slot.z ).s;
		if ( path.loop && this.s > path.length / 2 ) this.s -= path.length; // behind the line
		this.progress = this.s;
		this.finished = false;
		this.throttle = 0;
		this.rpm = 0.12;
		this.steer = 0;
		this.vel.set( 0, 0, 0 );
		// endurance (RaceGame sets fuel / tank when the race needs them)
		this.fuel = null;
		this.tank = 0;
		this.cond = 1;
		this.pitPlan = false;
		this.pitT = 0;
		this.pits = 0;
		this.pitLane = null;
		this._pitLap = - 1;
		this.pose( 0 );

	}

	// endurance: the fuel and the pit stop. Returns the engine's share of its power, and sets the speed cap
	// (this._pitV) and the lane (this.pitLane) for a pit stop
	_endurance( dt, ctx, go ) {

		const E = ctx.endurance;
		this._pitV = Infinity;
		if ( ! E || this.fuel === null ) return 1;
		const path = ctx.path, L = path.length;
		const dPit = ( ( ( E.pit.s - this.s ) % L ) + L ) % L;
		if ( go && ! this.finished ) {

			// coming up to the pit: in this time, or can it make the next pass (and the finish)?
			const lap = Math.floor( ( this.s - E.pit.s ) / L );
			if ( ! this.pitPlan && dPit < 420 && dPit > 120 && this._pitLap !== lap ) {

				this._pitLap = lap;
				// (by its own burn so far: the nitrous drinks)
				const rate = Math.max( 1, this._burnRate || 1 );
				const left = ( E.laps * L - this.progress ) * rate;
				const margin = 1.02 + 0.03 * ( 1 - this.skill );
				if ( left > this.fuel && ( this.fuel < ( dPit + L ) * rate * margin || this.cond < 0.4 ) ) this.pitPlan = true;

			}

			if ( this.pitPlan ) {

				if ( this.pitT > 0 ) {

					// in the pit: filling up
					this.pitT -= dt;
					this._pitV = 0;
					this.pitLane = E.pit.lat;
					this.fuel = Math.min( this.tank, this.fuel + E.refuel * dt );
					this.cond = Math.min( 1, this.cond + dt * 0.25 );
					if ( this.pitT <= 0 ) {

						this.pitPlan = false;
						this.pits ++;
						this.pitLane = null;
						this.fuel = Math.max( this.fuel, this._pitFill );

					}

				} else {

					const passed = dPit > L - 40;
					const d = passed ? 0 : dPit;
					if ( d < 180 + this.u * 3 ) this.pitLane = E.pit.lat;
					// brake to a stop at the pontoon (at what the reverse bucket / drive can really do)
					const brake = 0.7 * this.T0 * 0.55 / this.m + 0.6;
					this._pitV = Math.max( 1.5, Math.sqrt( 2 * brake * Math.max( 0, d - 4 ) ) );
					if ( ( d < 10 || passed ) && this.u < 5 ) {

						// what it needs to the flag (and a little), or a full tank
						const need = ( E.laps * L - this.progress ) * Math.max( 1, this._burnRate || 1 ) * ( 1.05 + 0.05 * ( 1 - this.skill ) );
						this._pitFill = Math.min( this.tank, need );
						this.pitT = Math.max( 0, this._pitFill - this.fuel ) / E.refuel + ( this.cond < 0.95 ? 1.5 : 0 ) + 1.2 * ( 1 - this.skill ) + Math.random() * 0.8;
						this.u = 0;

					} else if ( passed && this.u >= 4 ) {

						// overshot it: round again
						this.pitPlan = false;
						this.pitLane = null;

					}

				}

			}

		}

		if ( ! this.pitPlan ) this.pitLane = null;
		return this.fuel > 0 ? 0.88 + 0.12 * this.cond : 0.12;

	}

	_burn( dt, ctx, boost ) {

		const E = ctx.endurance;
		if ( ! E || this.fuel === null || this.pitT > 0 ) return;
		const thr = Math.max( 0, this.throttle );
		const d = this.u * dt;
		const used = d * ( 0.35 + 0.65 * Math.pow( thr, 1.5 ) ) * ( boost > 1 ? 1.5 : 1 );
		this.fuel = Math.max( 0, this.fuel - used );
		if ( d > 0 ) this._burnRate = ( this._burnRate || 1 ) + ( used / d - ( this._burnRate || 1 ) ) * Math.min( 1, d / 600 );
		this.cond = Math.max( 0, this.cond - d * thr * E.wear );

	}

	// the fastest it should be going at distance d ahead along the course (corner speed)
	cornerSpeed( path, s ) {

		const p = path.at( s, this._tmp || ( this._tmp = {} ) );
		return cornerSpeed( this.turn, p.k, 0.5 + 0.12 * this.skill );

	}

	update( dt, ctx ) {

		if ( ! this.active ) return;
		const path = ctx.path;
		const def = this.def;
		// ---- where it is on the course
		const pr = path.project( this.pos.x, this.pos.z, this.s - this.lap * path.length * 0 );
		let s = pr.s;
		// unwrap s across the start line (progress keeps counting laps)
		if ( path.loop ) {

			const prev = ( ( this.s % path.length ) + path.length ) % path.length;
			let ds = s - prev;
			if ( ds < - path.length / 2 ) ds += path.length;
			if ( ds > path.length / 2 ) ds -= path.length;
			this.s += ds;

		} else this.s = s;

		this.progress = this.s;
		this.lat = pr.lat;

		// ---- speed plan: the slowest corner ahead, braked to in time
		const go = ctx.go && ! this.finished;
		const pm = this._endurance( dt, ctx, go );
		const power = this.power * pm;
		const vTop = def.topSpeed * MPH * Math.cbrt( power / this.stats.stockPower * this.stats.dragMul ) * ( 0.95 + 0.06 * this.skill ) * ( ctx.rubber || 1 );
		let vWant = Math.min( vTop, this._pitV );
		const brake = 3.5 + 2 * this.skill; // m/s^2 the AI is willing to brake at
		const look = Math.max( 40, this.u * 3.5 );
		for ( let d = 8; d < look; d += 8 ) {

			const vc = this.cornerSpeed( path, this.s + d );
			const v = Math.sqrt( vc * vc + 2 * brake * d );
			if ( v < vWant ) vWant = v;

		}

		if ( this.finished ) vWant = Math.min( vWant, 8 );
		if ( ! go ) vWant = 0;
		// ---- engine: thrust / drag like the player's craft
		const u = this.u;
		this.throttle = vWant > u + 0.3 ? 1 : vWant < u - 1.5 ? - 0.2 : Math.max( 0.3, Math.min( 1, ( vWant - u ) * 0.5 + 0.6 ) );
		if ( ! go ) this.throttle = ctx.countdown ? 0.25 + 0.2 * Math.sin( ctx.time * 6 + this.index ) : 0;
		const n = Math.max( 0, this.throttle );
		// rpm as the player's engine: held down by the water (rising with speed), racing to the limiter in the air
		const loadedRpm = n * ( 0.76 + 0.26 * Math.min( 1, u / Math.max( 1, vTop ) ) );
		const rpmT = Math.max( 0.12, this.airborne ? n * 1.14 : loadedRpm );
		this.rpm += ( rpmT - this.rpm ) * Math.min( 1, dt / ( rpmT > this.rpm ? ( this.airborne ? 0.08 : 0.4 ) : 0.25 ) );
		if ( this.rpm > 1.06 ) this.rpm -= 0.04 + Math.random() * 0.03;
		// nitrous: the AI fires it on a straight, out of the corner
		if ( go && this.bottle > 0 && this.skill > 0.3 && Math.abs( path.at( this.s + 60 ).k ) < 0.004 && u > vTop * 0.6 && ctx.time % 7 < dt * 2 ) this.boostT = Math.min( this.bottle, 2.5 );
		this.boostT = Math.max( 0, ( this.boostT || 0 ) - dt );
		const boost = this.boostT > 0 ? 1 + this.stats.boostMul : 1;
		let F = 0;
		if ( go && this.throttle > 0 && ! this.airborne ) F = Math.min( this.T0 * boost * n * Math.min( 1, pm * 1.2 ), power * boost * n * n / Math.max( 0.5, u ) );
		const drag = this.cd * u * u + this._base( u );
		const brakeF = go && this.throttle < 0 ? this.T0 * 0.55 : 0;
		let a = ( F - drag * ( this.airborne ? 0.05 : 1 ) - brakeF ) / this.m;
		this.u = Math.max( 0, u + a * dt );
		if ( this.pitT > 0 ) this.u = 0;
		this._burn( dt, ctx, boost );
		// ---- steering: pure pursuit of a point ahead on the line, in its lane
		this.updateLane( ctx, dt );
		const la = Math.max( 14, this.u * 1.1 + this.length * 2 );
		const tp = path.at( this.s + la );
		const tx = tp.x + tp.nx * this.lane, tz = tp.z + tp.nz * this.lane;
		const want = Math.atan2( tx - this.pos.x, tz - this.pos.z );
		const err = wrap( want - this.yaw );
		const rMax = yawLimit( this.turn, this.u ) * ( go ? 1 : 0.2 ) * ( this.pitT > 0 ? 0.05 : 1 );
		const rWant = Math.max( - rMax, Math.min( rMax, err * ( 1.6 + this.u * 0.04 ) ) );
		this.yawRate += ( rWant - this.yawRate ) * Math.min( 1, dt * ( def.type === 'boat' ? 4 : 7 ) );
		if ( this.airborne ) this.yawRate *= 0.98;
		this.yaw = wrap( this.yaw + this.yawRate * dt );
		this.steer = rMax > 1e-3 ? Math.max( - 1, Math.min( 1, this.yawRate / rMax ) ) : 0;
		// speed lost turning (the drift's drag across the hull)
		this.u = Math.max( 0, this.u - 5 * this.m * this.yawRate * this.yawRate / this.latK * Math.min( 1, this.u / 6 ) * dt );
		// ---- move
		const fx = Math.sin( this.yaw ), fz = Math.cos( this.yaw );
		this.vel.set( fx * this.u, this.vy, fz * this.u );
		this.pos.x += fx * this.u * dt;
		this.pos.z += fz * this.u * dt;
		// keep off the land: steer back toward the course if it drifts into the shallows
		if ( ctx.terrain && ctx.terrain.heightAt( this.pos.x, this.pos.z ) > - 0.6 ) {

			const c = path.at( this.s );
			this.pos.x += ( c.x - this.pos.x ) * dt * 2;
			this.pos.z += ( c.z - this.pos.z ) * dt * 2;
			this.u *= 1 - dt * 2;

		}

		this.pose( dt );

	}

	// choose a lane: hold the racing line, move over to pass a slower craft ahead, keep off the buoys
	updateLane( ctx, dt ) {

		const path = ctx.path, half = path.track.width * 0.5 - this.beam;
		let target = this.laneTarget;
		for ( const o of ctx.racers ) {

			if ( o === this || ! o.active ) continue;
			const ds = o.progress - this.progress;
			if ( ds > 0 && ds < 18 + this.u * 0.5 ) {

				const dl = ( o.lat ?? 0 ) - this.lane;
				if ( Math.abs( dl ) < this.beam + ( o.beam || 1.2 ) + 1.2 ) {

					// pass on the side with more room
					const side = ( o.lat ?? 0 ) > 0 ? - 1 : 1;
					target = ( o.lat ?? 0 ) + side * ( this.beam + ( o.beam || 1.2 ) + 2 );

				}

			}

		}

		// pulling over to the pit pontoon
		if ( this.pitLane !== null ) {

			this.laneTarget = this.pitLane;
			this.lane += ( this.laneTarget - this.lane ) * Math.min( 1, dt * 1.6 );
			return;

		}

		// drift back toward the racing line (a little to the inside of the next corner)
		const k = path.at( this.s + 40 ).k;
		const inside = Math.max( - 1, Math.min( 1, k * 60 ) ) * half * 0.5;
		target += ( inside + this.drySide - target ) * Math.min( 1, dt * 0.25 );
		this.laneTarget = Math.max( - half, Math.min( half, target ) );
		this.lane += ( this.laneTarget - this.lane ) * Math.min( 1, dt * 0.9 );

	}

	// the water under it: heave, pitch and roll from the four probes; jumps off falling crests
	pose( dt ) {

		const q = this.query;
		const fx = Math.sin( this.yaw ), fz = Math.cos( this.yaw );
		const L = this.length * 0.42, B = this.beam * 0.45;
		const pts = [ [ fx * L, fz * L ], [ - fx * L, - fz * L ], [ fz * B, - fx * B ], [ - fz * B, fx * B ] ];
		if ( q && this.slot >= 0 ) {

			if ( q.cpuValid ) for ( let i = 0; i < 4; i ++ ) {

				const h = q.cpu[ ( this.slot + i ) * 4 ];
				if ( Number.isFinite( h ) && Math.abs( h ) < 8 ) this.h[ i ] = h;

			}

			for ( let i = 0; i < 4; i ++ ) q.setPoint( this.slot + i, this.pos.x + pts[ i ][ 0 ] + this.vel.x * q.latency, this.pos.z + pts[ i ][ 1 ] + this.vel.z * q.latency );

		}

		const mean = ( this.h[ 0 ] + this.h[ 1 ] + this.h[ 2 ] + this.h[ 3 ] ) / 4;
		// the bow meeting a crest: the water at the bow rising faster than the hull (for the spray)
		if ( dt > 0 ) {

			const rise = ( this.h[ 0 ] - ( this._h0 ?? this.h[ 0 ] ) ) / dt - ( this.vy || 0 );
			this._impactT = Math.max( 0, ( this._impactT || 0 ) - dt );
			if ( rise > 1.6 && this.u > 6 && ! this.airborne && this._impactT === 0 ) {

				this._impact = Math.min( 1, ( rise - 1.6 ) / 4 ) * Math.min( 1, this.u / 14 );
				this._impactT = 0.35;

			}

		}

		this._h0 = this.h[ 0 ];
		const Fn = this.u / Math.sqrt( GRAV * this.length );
		const rise = 0.12 * Math.min( 1, Math.max( 0, ( Fn - 0.4 ) / 0.8 ) ) * Math.sqrt( this.length / 3 );
		const target = mean + rise;
		if ( dt > 0 ) {

			if ( this.y > target + 0.05 ) {

				// above the water: falling
				this.vy -= GRAV * dt;
				this.airborne = this.y > target + 0.25;

			} else {

				const k = 60, c = 12;
				this.vy += ( k * ( target - this.y ) - c * this.vy ) * dt;
				if ( this.airborne && this.vy < - 2 ) {

					if ( this.onLand ) this.onLand( this, Math.min( 1, - this.vy / 7 ) );
					this.rpm -= 0.05 + 0.1 * Math.min( 1, - this.vy / 7 );

				}

				this.airborne = false;

			}

			this.y += this.vy * dt;
			if ( this.y < target - 0.3 ) {

				this.y = target - 0.3;
				this.vy = Math.max( this.vy, 0 );

			}

		}

		const wavePitch = Math.atan2( this.h[ 0 ] - this.h[ 1 ], 2 * L );
		const waveRoll = Math.atan2( this.h[ 2 ] - this.h[ 3 ], 2 * B );
		const k = Math.min( 1, dt * ( this.airborne ? 1.2 : 6 ) );
		const trim = ( 2.5 + 4 * Math.exp( - ( ( ( Fn - 0.6 ) / 0.3 ) ** 2 ) ) ) * Math.PI / 180;
		this.pitch += ( ( this.airborne ? this.pitch - 0.08 * dt * 4 : wavePitch * 0.8 + trim * Math.min( 1, Fn ) ) - this.pitch ) * k;
		const leanMax = ( this.def.lean || 10 ) * Math.PI / 180;
		this.lean += ( Math.max( - leanMax, Math.min( leanMax, this.yawRate * this.u / GRAV * leanMax ) ) - this.lean ) * Math.min( 1, dt * 5 );
		this.roll += ( waveRoll * 0.7 - this.roll ) * k;
		const g = this.visual.group;
		g.position.set( this.pos.x, this.y, this.pos.z );
		// yaw, then pitch (bow up = - about x), then roll (port down = - about z)
		_q.setFromEuler( _e.set( - this.pitch, this.yaw, - ( this.roll + this.lean ), 'YXZ' ) );
		g.quaternion.copy( _q );
		this.quaternion.copy( _q );
		this.prop = ( ( this.prop || 0 ) + this.rpm * 40 * dt ) % ( Math.PI * 2 );
		this.visual.update( this.steer, this.lean, Math.min( 1, this.u / 25 ), this.prop );

	}

	// ---- an online racer: another player's craft, placed where their game says it is (Net.js), a little
	// in the past so there's always a pair of reports to blend between; beyond the last, carried on along its
	// heading for a moment. The water still sets its heave, pitch and roll (pose).
	netReset() {

		this.snaps = [];
		this.remote = true;
		this.gone = false;

	}

	netPush( s ) {

		const S = this.snaps || ( this.snaps = [] );
		if ( S.length && s.rt <= S[ S.length - 1 ].rt ) return;
		S.push( s );
		if ( S.length > 40 ) S.shift();

	}

	netStep( dt, t ) {

		const S = this.snaps;
		if ( S && S.length ) {

			let i = S.length - 1;
			while ( i > 0 && S[ i ].rt > t ) i --;
			const a = S[ i ], b = S[ i + 1 ];
			let x, z, yaw, u;
			if ( b && t >= a.rt ) {

				const k = Math.min( 1, ( t - a.rt ) / Math.max( 1e-3, b.rt - a.rt ) );
				x = a.x + ( b.x - a.x ) * k;
				z = a.z + ( b.z - a.z ) * k;
				yaw = a.yaw + wrap( b.yaw - a.yaw ) * k;
				u = a.u + ( b.u - a.u ) * k;

			} else {

				// past the last report (or before the first): carried on along its heading, for 0.5 s at most
				const L = t < a.rt ? a : S[ S.length - 1 ];
				const ahead = Math.max( 0, Math.min( 0.5, t - L.rt ) );
				x = L.x + Math.sin( L.yaw ) * L.u * ahead;
				z = L.z + Math.cos( L.yaw ) * L.u * ahead;
				yaw = L.yaw;
				u = L.u;

			}

			const L = S[ S.length - 1 ];
			// a jump (a reset back onto the course): go straight there
			const far = Math.hypot( x - this.pos.x, z - this.pos.z ) > 40;
			const prevYaw = this.yaw ?? yaw;
			this.pos.x = far ? x : this.pos.x + ( x - this.pos.x ) * Math.min( 1, dt * 12 );
			this.pos.z = far ? z : this.pos.z + ( z - this.pos.z ) * Math.min( 1, dt * 12 );
			this.yaw = far ? yaw : wrap( prevYaw + wrap( yaw - prevYaw ) * Math.min( 1, dt * 12 ) );
			this.yawRate = dt > 0 ? wrap( this.yaw - prevYaw ) / dt : 0;
			this.u = Math.max( 0, u );
			this.throttle = L.thr ?? 0;
			this.steer = L.str ?? 0;
			this.rpm += ( ( L.rpm ?? 0.12 ) - this.rpm ) * Math.min( 1, dt * 8 );
			this.boostT = L.boost ? 0.2 : 0;
			this.s = this.progress = L.prog ?? this.progress;
			this.lap = L.lap ?? this.lap;
			this.vel.set( Math.sin( this.yaw ) * this.u, this.vy || 0, Math.cos( this.yaw ) * this.u );

		}

		this.pose( dt );

	}

	get speedMph() {

		return this.u / MPH;

	}

}
