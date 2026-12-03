import * as THREE from '../engine/index.js';
import { WORLD } from '../world/WorldLayout.js';
import { turnModel, yawLimit } from './Turning.js';

// Rigid-body physics of a planing race craft (jet ski or race boat) on the simulated ocean.
//
// The hull floats on buoyancy samples spread over its own lines (CraftLines.buildHullSamples: the
// sample areas float exactly its race weight), with water heights read back from the GPU wave field.
// On top of the hydrostatics:
//
//  * planing lift: dynamic lift grows with the Froude number past the hump and lifts the hull out of
//    the water, as long as the hull is in contact with it (it falls away over a crest: the craft
//    leaves the water and flies, lands, slams);
//  * resistance: a hump of wave-making drag around Fn 0.5 (getting on the plane), friction ~ u^2 above;
//    the drag coefficient is calibrated from the craft's stock top speed and power, so upgrades change
//    the top speed with the cube root of the power, as they would;
//  * thrust: power-limited, min( static thrust, P / u ); a jet pump loses it when the intake leaves the
//    water, a prop when it ventilates. It pushes at the stern, along the nozzle / drive, which swings
//    with the wheel: the side force out there is what turns the craft (there is no steering torque);
//  * steering authority: a jet steers with its throttle (the pump's flow), off it only the hull's own
//    little bite; a drive or rudder steers with the prop's wash and with the water speed;
//  * anisotropic drag: little along the hull, a lot across it (the keel and chines: the hull cuts the
//    water and carves), acting a little aft of the centre of mass, so it tracks straight;
//  * resistance to yaw growing with the water speed (it stops turning when the wheel is let go), sized
//    so the steering force gives each craft its turning (Turning.js);
//  * trim (boats and skis with trim): up for top speed, down for the hole shot and grip;
//  * a stabiliser toward the wave surface (it can't capsize), weak in the air;
//  * reverse / the reverse bucket brakes at speed;
//  * grounding on the terrain and the pier piles;
//  * landings: a slam (event + speed lost with the impact).
//
// The visual craft rides on top of the physics pose with its own spring-damped lean / pitch / heave
// (composeVisual), as in Water Wars: the hull banks into turns and the bow rises on the hump.
//
// The interface matches Water Wars' BoatController where the rest of the engine reads it (WakeSim,
// BoatSpray, Birds, audio): position, quaternion, velocity, angular, throttle, steer, rpm, driven,
// model, toWorld, forward, getYaw, toVisual, visualPosition / visualQuaternion, bowWorld, sternWorld.

const RHO = 1025;
const GRAV = 9.81;
const DEG = Math.PI / 180;
const MAX_SAMPLES = 40;
const ADDED_SWAY = 1.4; // the water carried along sideways: the mass a side force has to move
const sstep = THREE.MathUtils.smoothstep;
const clamp = THREE.MathUtils.clamp;

const _F = new THREE.Vector3(), _T = new THREE.Vector3(), _com = new THREE.Vector3(), _p = new THREE.Vector3();
const _r = new THREE.Vector3(), _f = new THREE.Vector3(), _vp = new THREE.Vector3(), _vl = new THREE.Vector3();
const _a = new THREE.Vector3(), _fwd = new THREE.Vector3(), _side = new THREE.Vector3(), _up = new THREE.Vector3();
const _v = new THREE.Vector3(), _g = new THREE.Vector3(), _n = new THREE.Vector3(), _wo = new THREE.Vector3();
const _c1 = new THREE.Vector3(), _c2 = new THREE.Vector3(), _c3 = new THREE.Vector3(), _c4 = new THREE.Vector3(), _c5 = new THREE.Vector3();
const _invQ = new THREE.Quaternion(), _dq = new THREE.Quaternion(), _euler = new THREE.Euler();

export class CraftController {

	constructor( { model, query, terrain, colliders } ) {

		this.model = model;
		this.query = query;
		this.terrain = terrain;
		this.colliders = colliders;
		this.slot = query.allocate( 'craftHull', MAX_SAMPLES + 2 ); // + intake / prop probes
		this.samples = [];
		this.ns = 0;
		this.waterH = new Float32Array( MAX_SAMPLES + 2 );
		this.waterV = new Float32Array( MAX_SAMPLES + 2 );
		this.waterOff = new Float32Array( MAX_SAMPLES + 2 );
		this.hEff = new Float32Array( MAX_SAMPLES + 2 );
		this.qx = new Float32Array( MAX_SAMPLES + 2 );
		this.qz = new Float32Array( MAX_SAMPLES + 2 );
		this.gx = new Float32Array( MAX_SAMPLES + 2 );
		this.gz = new Float32Array( MAX_SAMPLES + 2 );

		this.position = new THREE.Vector3().copy( WORLD.boatDock.position );
		this.quaternion = new THREE.Quaternion();
		this.velocity = new THREE.Vector3();
		this.angular = new THREE.Vector3();
		this.visualQuaternion = new THREE.Quaternion();
		this.visualPosition = new THREE.Vector3();
		this.bowWorld = new THREE.Vector3();
		this.sternWorld = new THREE.Vector3();
		this.berth = { position: WORLD.boatDock.position.clone(), heading: WORLD.boatDock.heading };
		this.mooring = { anchor: WORLD.boatDock.position.clone(), heading: WORLD.boatDock.heading };
		this.hullK = { length: 1, beam: 1 };

		this.throttle = 0; this.steer = 0; this.rpm = 0; this.trim = 0; this.trimTarget = 0;
		this.driven = false;
		this.moored = false;
		this.hold = false; // engine runs, no drive (the start line)
		this.boost = 0; // 0..1 nitrous
		this.powerMul = 1; // the engine's share of its power (an endurance race: worn, or out of fuel)
		this.turbo = 0; this.bovCount = 0; this.bovAmt = 0; // turbo boost 0..1, blow-off valve events
		this.speed = 0; this.forwardSpeed = 0; this.thrust = 0;
		this.wetFraction = 0; this.immersion = 1; this.airTime = 0; this.airborne = false;
		this.slam = 0; this.onSlam = null; this.onLand = null;
		this.hasWater = false;
		this._acc = 0; this._age = 0;
		this.handling = null; // (Water Wars' per-boat handling: unused here)
		this.vis = this._newVis();
		this.stats = null;

	}

	_newVis() {

		return { pitch: 0, pitchV: 0, roll: 0, rollV: 0, heave: 0, heaveV: 0, acc: 0, uPrev: 0, t: Math.random() * 100, bobP: 0, bobR: 0, bobH: 0 };

	}

	// ---------------------------------------------------------------- set up a craft

	// def: VEHICLES entry; lines: its CraftLines; stats: the tuned numbers (Upgrades.craftStats)
	setCraft( def, lines, stats ) {

		this.def = def;
		this.lines = lines;
		this.stats = stats;
		const m = this.mass = stats.mass;
		const L = lines.length, B = lines.p.B;
		const S = lines.buildHullSamples( 8, 5 );
		// the sample areas float the lines' displacement: rescale to this mass (upgrades change the weight)
		const k = m / ( lines.mass || m );
		this.samples = S.map( ( s ) => ( {
			p: new THREE.Vector3( s.position.x, s.position.y * Math.sqrt( k ), s.position.z ),
			area: s.area * Math.sqrt( k ), top: s.top,
		} ) );
		this.ns = this.samples.length;
		this.designImm = 0;
		let areaSum = 0;
		for ( const s of this.samples ) {

			this.designImm += s.area * Math.max( 0, - s.p.y );
			areaSum += s.area;

		}

		// heave damping per m^2 of sample area: ~0.5 of critical for the whole waterplane
		this.heaveC = 2 * 0.5 * Math.sqrt( RHO * GRAV * areaSum * m ) / Math.max( 0.1, areaSum );
		// turning: the yaw rate at low speed (rad/s), the lateral g at top speed
		this.turn = turnModel( def, stats );
		this.turnG = this.turn.g;
		this.turnR = this.turn.r;
		// centre of mass over the centre of buoyancy, raised by the rider / crew and the deck
		const cob = lines.centerOfBuoyancy;
		this.com = new THREE.Vector3( 0, def.comY ?? ( def.type === 'boat' ? 0.25 : 0.32 ), cob.z + ( def.comZ || 0 ) );
		this.inertia = new THREE.Vector3( m * ( 0.26 * L ) ** 2, m * ( 0.28 * L ) ** 2, m * ( 0.36 * B ) ** 2 );
		// the hull's lateral area (the keel, the chines, the drive)
		const dl = ( def.type === 'boat' ? 0.16 : 0.13 ) * Math.sqrt( L / 3.3 );
		this.latArea = dl * L * 0.93;

		// propulsion
		this.nozzle = this.model.propeller;
		this.intakeZ = lines.zAft + L * ( def.propulsion === 'jet' ? 0.25 : 0.05 );
		const P = stats.stockPower; // calibrated on the stock engine: upgrades then add speed
		const vmax = def.topSpeed * 0.44704;
		this.vmaxDesign = vmax;
		// hump drag (getting on the plane) and the calibrated friction / form drag
		this.humpK = def.type === 'boat' ? 0.16 : 0.12;
		this.cd = Math.max( 1, ( P / vmax - this._baseDrag( vmax, m ) ) / ( vmax * vmax ) );
		this.cd /= stats.dragMul || 1;
		this.cd *= def.dragTrim || 1; // a hull whose shape runs faster or slower than the calibration expects
		this.T0 = stats.launch * m * GRAV;
		this.liftK = def.type === 'boat' ? 0.72 : 0.78;
		this.subCap = Math.max( 0.4, ( lines.sheerY( 0.4 ) - lines.keelY( 0.4 ) ) * 1.3 );
		this.hullK = { length: L / 8.2, beam: B / 3 };
		// steering
		this.steerMax = Math.min( 0.7, def.steer * ( stats.steerMul || 1 ) );
		// the stern's side force at full lock and full authority: the jet's (or the prop wash's and the
		// rudder's) momentum turned through the nozzle's swing
		const jet = def.propulsion === 'jet';
		this.sternArm = Math.max( 0.3 * L, this.com.z - this.nozzle.z );
		this.steerF = this.T0 * ( jet ? 2.4 : 2.6 ) * Math.sin( this.steerMax );
		// the resistance to yaw that balances it at the craft's yaw rates: part of it is the hull's side
		// force acting a little aft of the centre of mass (clr), the rest the appendages' (yawDrag)
		const perU = this.steerF / this.turn.A; // x an arm (m): N m per (rad/s) per (m/s)
		this.clr = Math.min( 0.06 * L, 0.3 * perU * this.sternArm / ( ADDED_SWAY * m ) );
		this.yawDrag = perU * ( this.sternArm - this.clr ); // x ( u + u0 ), less the clr's part
		this.grip = def.grip * ( stats.gripMul || 1 );
		this.wn = def.type === 'boat' ? clamp( 2.6 - L * 0.06, 1.5, 2.4 ) : 3.0; // stabiliser stiffness (rad/s)
		this.visualLength = L;
		this.contactPoints = [];
		for ( const t of [ 0.02, 0.3, 0.6, 0.85 ] ) {

			this.contactPoints.push( new THREE.Vector3( 0, lines.keelY( t ) - 0.02, lines.zAt( t ) ) );
			for ( const s of [ 1, - 1 ] ) this.contactPoints.push( new THREE.Vector3( s * lines.chineX( t ), lines.chineY( t ), lines.zAt( t ) ) );

		}

		this.outline = [];
		for ( const t of [ 0, 0.2, 0.45, 0.7, 0.88, 1 ] ) for ( const s of [ 1, - 1 ] ) this.outline.push( new THREE.Vector3( s * lines.sheerX( t ), 0.3, lines.zAt( t ) ) );
		this.hasWater = false;
		this._meanH = null;
		this.vis = this._newVis();
		this.apply();

	}

	// the resistance besides the calibrated u^2 term: the planing hump, a little linear friction and a
	// low-speed term that brings a craft with no throttle to rest
	_baseDrag( u, m = this.mass ) {

		return this._hump( u ) + m * 0.008 * u + m * 0.15 * Math.min( u, 1 );

	}

	_hump( u ) {

		const Fn = u / Math.sqrt( GRAV * this.lines.length );
		return this.mass * GRAV * this.humpK * Math.exp( - ( ( ( Fn - 0.48 ) / 0.26 ) ** 2 ) );

	}

	// ---------------------------------------------------------------- the frame helpers (BoatController's)

	toWorld( local, out ) {

		return out.copy( local ).applyQuaternion( this.quaternion ).add( this.position );

	}

	toVisual( local, out ) {

		return out.copy( local ).applyQuaternion( this.visualQuaternion ).add( this.visualPosition );

	}

	forward( out ) {

		return out.set( 0, 0, 1 ).applyQuaternion( this.quaternion );

	}

	getYaw() {

		const f = this.forward( _g );
		return Math.atan2( f.x, f.z );

	}

	// the water height near a point on the hull (the nearest buoyancy sample's: BoatSpray's contacts)
	sampleWaterAt( p ) {

		let best = 0, bd = Infinity;
		for ( let i = 0; i < this.ns; i ++ ) {

			this.toWorld( this.samples[ i ].p, _c1 );
			const d = ( _c1.x - p.x ) ** 2 + ( _c1.z - p.z ) ** 2;
			if ( d < bd ) {

				bd = d;
				best = this.hasWater ? this.hEff[ i ] : 0;

			}

		}

		return best;

	}

	// place the craft at rest (start grid, respawn)
	place( x, z, yaw ) {

		this.position.set( x, 0, z );
		this.quaternion.setFromAxisAngle( _v.set( 0, 1, 0 ), yaw );
		this.velocity.set( 0, 0, 0 );
		this.angular.set( 0, 0, 0 );
		this.throttle = 0; this.steer = 0; this.rpm = this.driven ? 0.15 : 0;
		this.vis = this._newVis();
		this._meanH = null;
		this.hasWater = false; // re-prime the water under the new place
		this.airTime = 0; this.airborne = false;
		this.apply();

	}

	reset() {

		this.place( this.berth.position.x, this.berth.position.z, this.berth.heading );

	}

	rightBoat() {

		const yaw = this.getYaw();
		this.quaternion.setFromAxisAngle( _v.set( 0, 1, 0 ), Number.isFinite( yaw ) ? yaw : 0 );
		this.angular.set( 0, 0, 0 );
		this.apply();

	}

	setInput( throttle, steer, dt ) {

		this.throttleTarget = throttle;
		// a race throttle answers quickly; the steering springs back when let go
		this.throttle += ( throttle - this.throttle ) * ( 1 - Math.exp( - dt * 7 ) );
		const back = steer === 0 || Math.sign( steer ) !== Math.sign( this.steer );
		this.steer += ( steer - this.steer ) * ( 1 - Math.exp( - dt * ( back ? 11 : this.def && this.def.type === 'boat' ? 6 : 8 ) ) );
		if ( steer === 0 && Math.abs( this.steer ) < 0.002 ) this.steer = 0;
		this.trim += ( this.trimTarget - this.trim ) * ( 1 - Math.exp( - dt * 1.5 ) );

	}

	// ---------------------------------------------------------------- water read-back (as BoatController)

	queueQueries() {

		const q = this.query, lead = q.latency;
		for ( let i = 0; i < this.ns; i ++ ) {

			this.toWorld( this.samples[ i ].p, _v ).addScaledVector( this.velocity, lead );
			q.setPoint( this.slot + i, _v.x, _v.z );

		}

		// intake / prop probe (two slots after the samples)
		this.toWorld( _v.set( 0, 0, this.intakeZ ), _v ).addScaledVector( this.velocity, lead );
		q.setPoint( this.slot + MAX_SAMPLES, _v.x, _v.z );
		this.toWorld( this.nozzle, _v ).addScaledVector( this.velocity, lead );
		q.setPoint( this.slot + MAX_SAMPLES + 1, _v.x, _v.z );

	}

	readQueries() {

		const q = this.query;
		if ( ! q.cpuValid || q.version === this._qVersion ) return;
		const dt = q.resultTime - ( this._qTime ?? q.resultTime );
		this._qVersion = q.version;
		this._qTime = q.resultTime;
		const c = q.cpu, pts = q.resultInputs;
		for ( let j = 0; j < this.ns + 2; j ++ ) {

			const i = j < this.ns ? j : MAX_SAMPLES + ( j - this.ns );
			const k = ( this.slot + i ) * 4;
			let h = c[ k ];
			if ( ! Number.isFinite( h ) ) h = this.hasWater ? this.waterH[ i ] : 0;
			const nx = Number.isFinite( c[ k + 1 ] ) ? c[ k + 1 ] : 0, nz = Number.isFinite( c[ k + 2 ] ) ? c[ k + 2 ] : 0;
			const ny = Math.sqrt( Math.max( 1 - nx * nx - nz * nz, 0.05 ) );
			const gx = - nx / ny, gz = - nz / ny;
			let w = 0;
			if ( this.hasWater && dt > 1e-4 ) {

				const dx = pts[ k ] - this.qx[ i ], dz = pts[ k + 1 ] - this.qz[ i ];
				w = ( h - this.waterH[ i ] - 0.5 * ( ( gx + this.gx[ i ] ) * dx + ( gz + this.gz[ i ] ) * dz ) ) / dt;

			}

			this.waterOff[ i ] = this.hasWater ? this.hEff[ i ] - h : 0;
			this.waterV[ i ] += ( clamp( w, - 3, 3 ) - this.waterV[ i ] ) * 0.5;
			this.waterH[ i ] = h;
			this.hEff[ i ] = h + this.waterOff[ i ];
			this.qx[ i ] = pts[ k ]; this.qz[ i ] = pts[ k + 1 ];
			this.gx[ i ] = gx; this.gz[ i ] = gz;

		}

		this._age = 0;
		if ( ! this.hasWater ) {

			// first water under a newly placed craft: sit it on the mean surface
			let mean = 0;
			for ( let i = 0; i < this.ns; i ++ ) mean += this.waterH[ i ];
			this.position.y = mean / Math.max( 1, this.ns );

		}

		this.hasWater = true;

	}

	// the yaw rate it holds at speed u (m/s)
	yawLimit( u ) {

		return yawLimit( this.turn, u );

	}

	// ---------------------------------------------------------------- per frame

	update( dt ) {

		this.readQueries();
		if ( ! this.hasWater || ! this.stats ) {

			this.updateVisual( dt );
			this.apply();
			return;

		}

		this.updateEngine( Math.min( dt, 0.1 ) );

		const h = 1 / 120;
		this._acc += Math.min( dt, 0.1 );
		let steps = 0;
		while ( this._acc >= h && steps < 12 ) {

			this.step( h );
			this.limitTilt();
			this.limitSpeed();
			this._acc -= h;
			steps ++;

		}

		if ( ! this.isFinite() ) this.reset();
		this.slam = Math.max( 0, this.slam - dt * 3 );
		const m = this.model;
		if ( m.setThrottle ) m.setThrottle( this.throttle );
		if ( m.setSteering ) m.setSteering( this.steer );
		if ( m.setPropellerRPM ) m.setPropellerRPM( this.rpm * 3000 * Math.sign( this.throttle || 1 ) );
		this.updateVisual( dt );
		this.apply();

	}

	// The engine's speed from the physics, not just the throttle lever (rpm: 0 off, ~0.12 idle, 1 the rated
	// rpm, up to ~1.1 on the limiter):
	//   loaded    the pump / prop in the water holds the engine down to a speed set by the hull's speed
	//             (slip): full throttle from a standstill it sits near its stall rpm, and pulls up to the
	//             rated rpm as the boat comes up to speed
	//   unloaded  the intake / prop out of the water (airborne, ventilating, or held on the start line): it
	//             races up in a fraction of a second, hits the limiter and bounces off it (fuel cut)
	//   landing   back in the water it bogs: the load comes back with the impact
	// load (0..1): how hard the engine is working, for the sound; limiting: the limiter is cutting.
	updateEngine( dt ) {

		const lever = this.driven ? Math.abs( this.throttle ) : 0;
		const idle = this.driven ? 0.12 : 0;
		// the drive the thrust uses: the throttle, spooled (as tuned); the rpm below is what you hear and see
		this.spool = ( this.spool || 0 ) + ( Math.max( lever, idle ) - ( this.spool || 0 ) ) * ( 1 - Math.exp( - dt / ( lever > ( this.spool || 0 ) ? 0.35 : 0.5 ) ) );
		const bite = this.hasWater ? Math.min( 1, Math.max( 0, this.bite ?? 1 ) ) : 1;
		const inWater = this.airborne || this.hold ? 0 : bite;
		const u = Math.max( 0, this.forwardSpeed || 0 );
		const vTop = this.vmaxDesign ? this.vmaxDesign * Math.cbrt( ( this.stats.power / this.stats.stockPower ) * ( this.stats.dragMul || 1 ) ) : 20;
		const speedK = Math.min( 1, u / Math.max( 1, vTop ) );
		const loaded = lever * ( 0.76 + 0.26 * speedK ) * ( 1 + 0.03 * this.boost ); // (tops out at 1.02-1.05: under the limiter)
		const free = lever * 1.14;
		const target = Math.max( idle, free + ( loaded - free ) * inWater );
		const rising = target > this.rpm;
		// unloaded it spins up very fast (a jet's impeller sucking air), loaded it follows the load
		const tau = rising ? 0.08 + 0.42 * inWater : 0.18 + 0.3 * ( 1 - lever );
		this.rpm += ( target - this.rpm ) * ( 1 - Math.exp( - dt / tau ) );
		// the rev limiter: past the rated rpm a fuel cut knocks it back a few percent, again and again
		this.limitT = Math.max( 0, ( this.limitT || 0 ) - dt );
		if ( this.rpm > 1.06 && this.limitT === 0 ) {

			this.rpm -= 0.05 + Math.random() * 0.025;
			this.limitT = 0.055 + Math.random() * 0.03;

		}

		this.limiting = this.limitT > 0.02;
		// the turbo: boost builds with the exhaust flow (rpm under throttle) after the turbo's lag, and a
		// lift dumps it through the blow-off valve (bovCount ticks: the sound listens for it)
		const tb = this.stats && this.stats.turbo;
		if ( tb && tb.lv > 0 ) {

			const want = lever * sstep( this.rpm, 0.3, 0.85 );
			const tauB = want > this.turbo ? tb.lag : 0.14;
			this.turbo += ( want - this.turbo ) * ( 1 - Math.exp( - dt / tauB ) );
			if ( lever > 0.6 && this.turbo > 0.22 ) this._bovArmed = true;
			if ( this._bovArmed && lever < 0.3 ) {

				this._bovArmed = false;
				this.bovAmt = this.turbo;
				this.bovCount ++;

			}

		} else this.turbo = 0;

		// load: the thrust it is making against what it could (and a jolt on landing)
		const load = this.T0 > 0 ? Math.min( 1, Math.abs( this.thrust ) / ( this.T0 * 0.6 ) ) : 0;
		this.load = ( this.load || 0 ) + ( Math.max( load * inWater, lever * 0.15 ) - ( this.load || 0 ) ) * ( 1 - Math.exp( - dt / 0.12 ) );
		if ( this._bog > 0 ) {

			this.rpm -= this._bog;
			this.load = Math.min( 1, this.load + this._bog * 3 );
			this._bog = 0;

		}

	}

	step( h ) {

		const m = this.mass, st = this.stats, def = this.def;
		const F = _F.set( 0, - m * GRAV, 0 );
		const T = _T.set( 0, 0, 0 );
		const comW = this.toWorld( this.com, _com );
		const invQ = _invQ.copy( this.quaternion ).invert();
		const addForceAt = ( f, pw ) => {

			F.add( f );
			T.add( _r.copy( pw ).sub( comW ).cross( f ) );

		};

		this._age = Math.min( this._age + h, 0.12 );
		const blend = Math.exp( - h / 0.06 );
		const ns = this.ns;
		for ( let i = 0; i < ns + 2; i ++ ) {

			const k = i < ns ? i : MAX_SAMPLES + ( i - ns );
			this.waterOff[ k ] *= blend;
			this.hEff[ k ] = this.waterH[ k ] + this.waterV[ k ] * this._age + this.waterOff[ k ];

		}

		// ---- buoyancy + heave damping per sample (damping: a fixed ratio of critical over the waterplane)
		let wetArea = 0, totalArea = 0, imm = 0;
		for ( let i = 0; i < ns; i ++ ) {

			const s = this.samples[ i ];
			const pw = this.toWorld( s.p, _p );
			const depth = this.hEff[ i ] - pw.y;
			totalArea += s.area;
			if ( depth <= 0 ) continue;
			const cap = this.subCap;
			const sub = Math.min( depth, cap );
			const wk = Math.min( 1, depth / 0.12 );
			wetArea += s.area * wk;
			imm += s.area * sub;
			_vp.copy( this.angular ).cross( _r.copy( pw ).sub( comW ) ).add( this.velocity );
			const vy = _vp.y - this.waterV[ i ] * 0.6;
			const over = Math.max( 0, depth - ( s.top - s.p.y ) );
			_f.set( 0, RHO * GRAV * s.area * ( sub + 3 * Math.min( over, cap ) ) - ( this.heaveC * vy + this.heaveC * 0.4 * vy * Math.abs( vy ) ) * s.area * wk, 0 );
			addForceAt( _f, pw );

		}

		const wet = this.wetFraction = totalArea > 0 ? wetArea / totalArea : 0;
		this.immersion = this.designImm > 0 ? imm / this.designImm : 0;
		const wetD = Math.min( 1, wet * 3 ); // hydrodynamic forces: any real contact
		const fwd = this.forward( _fwd );
		const side = _side.set( 1, 0, 0 ).applyQuaternion( this.quaternion ); // port
		const up = _up.set( 0, 1, 0 ).applyQuaternion( this.quaternion );
		_vl.copy( this.velocity ).applyQuaternion( invQ );
		const u = _vl.z, vs = _vl.x;
		this.speed = this.velocity.length();
		this.forwardSpeed = u;
		const aLoc = _a.copy( this.angular ).applyQuaternion( invQ );
		const au = Math.abs( u );
		const L = this.lines.length;
		const Fn = au / Math.sqrt( GRAV * L );

		// ---- airborne bookkeeping: a landing is a slam
		const inAir = wet < 0.02;
		if ( inAir ) {

			this.airTime += h;
			if ( this.airTime > 0.12 ) this.airborne = true;
			this._vyAir = this.velocity.y;

		} else {

			if ( this.airborne ) {

				const vy = Math.min( 0, this._vyAir ?? 0 );
				const s = clamp( - vy / 7, 0, 1 );
				this.slam = Math.max( this.slam, s );
				// the hull smacks down: speed lost with the impact (more nose-down, more lost)
				const noseDown = Math.max( 0, - fwd.y );
				this.velocity.multiplyScalar( 1 - 0.08 * s - 0.25 * s * noseDown );
				// the engine bogs as the pump / prop bites again
				this._bog = 0.05 + 0.14 * s;
				if ( this.onLand ) this.onLand( s, this.airTime );
				if ( this.onSlam && s > 0.15 ) this.onSlam( s );

			}

			this.airTime = 0;
			this.airborne = false;

		}

		// ---- trim: up = less wetted hull (faster, looser), down = more grip and launch
		const trim = this.trim;
		const trimDrag = 1 - 0.07 * trim;
		const trimGrip = 1 - 0.28 * Math.max( 0, trim ) + 0.12 * Math.max( 0, - trim );
		const trimLaunch = 1 + 0.12 * Math.max( 0, - trim ) - 0.1 * Math.max( 0, trim );

		// ---- resistance along the hull (through the centre of mass: the visual craft does the pitching)
		const R = ( this.cd * trimDrag * au * au + this._baseDrag( au ) ) * wetD;
		_p.copy( comW );
		addForceAt( _f.copy( fwd ).multiplyScalar( - R * Math.sign( u ) ), _p );
		// air drag
		F.addScaledVector( this.velocity, - 0.5 * 1.2 * 0.5 * ( this.lines.p.B * 0.9 ) * this.speed );

		// ---- planing lift: grows past the hump, needs the hull in the water (Savitsky-ish, through the
		// centre of pressure slightly aft of the centre of mass)
		const contact = sstep( this.immersion, 0.0, 0.35 );
		const lift = m * GRAV * this.liftK * sstep( Fn, 0.32, 1.25 ) * contact * ( 1 + 0.08 * trim ) * Math.max( 0, Math.sign( u ) );
		F.addScaledVector( up, lift );

		// ---- across the hull: the keel and chines' side force against the drift (lift ~ u * v, cross-flow drag
		// ~ v|v|, a little skin friction at low speed), far more than the drag along it: it bends the track
		// round to the heading. It acts a little aft of the centre of mass (clr), so the craft weathervanes
		// straight; the height of the centre of mass, so it doesn't heel the hull (the visual craft leans).
		const grip = this.grip * trimGrip;
		{

			const Y = - ( 0.5 * RHO * this.latArea * ( 1.6 * grip * au * vs + 1.4 * vs * Math.abs( vs ) ) + m * 0.4 * vs ) * wetD;
			addForceAt( _f.copy( side ).multiplyScalar( Y ), _p.copy( comW ).addScaledVector( fwd, - this.clr ) );

		}

		// ---- propulsion
		const intakeDepth = this.hEff[ MAX_SAMPLES ] - this.toWorld( _v.set( 0, this.lines.keelY( 0.25 ), this.intakeZ ), _c1 ).y;
		const propDepth = this.hEff[ MAX_SAMPLES + 1 ] - this.toWorld( this.nozzle, _c2 ).y;
		const jet = def.propulsion === 'jet';
		const bite = jet ? clamp( intakeDepth / 0.12 + 0.3, 0, 1 ) : clamp( propDepth / 0.25 + ( def.propulsion === 'surface' ? 0.8 : 0.4 ), 0, 1 );
		this.bite = bite;
		const dir = this.driven && ! this.hold ? Math.sign( this.throttle ) : 0;
		const n = Math.min( 1, this.spool || 0 ) * ( this.driven && Math.abs( this.throttle ) > 0.02 ? 1 : 0 );
		const boost = 1 + this.boost * ( st.boostMul || 0.35 );
		// (the stats' power is at full boost: off boost a turbo engine makes its own)
		const tb = st.turbo;
		const turboK = tb && tb.lv > 0 ? ( 1 + ( tb.power - 1 ) * this.turbo ) / tb.power : 1;
		const pm = this.powerMul;
		const P = st.power * boost * turboK * Math.min( 1, n * n * 1.1 ) * pm;
		let thrust = 0;
		if ( dir > 0 ) thrust = Math.min( this.T0 * trimLaunch * boost * n * Math.min( 1, pm * 1.2 ), P / Math.max( 0.5, u ) );
		else if ( dir < 0 ) thrust = - this.T0 * 0.55 * n; // reverse / the reverse bucket: brakes at speed
		thrust *= bite;
		this.thrust = thrust;
		// the thrust pushes at the stern, along the nozzle / drive: it swings with the wheel
		const delta = this.steer * this.steerMax;
		const stern = _c3.copy( comW ).addScaledVector( fwd, - this.sternArm );
		addForceAt( _f.copy( fwd ).multiplyScalar( thrust * Math.cos( delta ) ), stern );
		// the side force out there, by how much there is to steer with: the throttle (the pump's flow, the
		// prop's wash over the rudder) and the water speed (the drive / rudder in the flow; on a jet only the
		// hull's and sponsons' own bite, so it needs throttle to turn)
		const flow = Math.min( 1, n * 1.05 ) * bite;
		const speedK = Math.min( 1, au / ( jet ? 8 : 10 ) );
		const wash = def.propulsion === 'shaft' ? 0.45 : def.propulsion === 'surface' ? 0.4 : 0.55;
		let authority;
		// (a jet's nozzle keeps much of its bite on part throttle: you can feather it round a hairpin)
		if ( jet ) authority = Math.max( Math.pow( flow, 0.55 ), 0.26 * speedK * wetD );
		else authority = Math.min( 1, flow * wash * ( 1 + 0.5 * ( 1 - speedK ) ) + 0.65 * speedK * speedK * Math.min( 1, 0.4 + bite ) * wetD );
		// going astern the bow swings the other way (the stern follows the drive), gently; braking on the
		// bucket with way on, it still steers ahead
		const sense = dir < 0 ? clamp( ( u + 0.5 ) / 1.25 - 1, - 0.4, 1 ) : dir === 0 && u < - 0.5 ? - 1 : 1;
		this.authority = authority;
		const swing = Math.sin( delta ) / Math.sin( this.steerMax );
		addForceAt( _f.copy( side ).multiplyScalar( - swing * this.steerF * authority * sense * trimGrip ), stern );

		// ---- resistance to yaw (the hull and its appendages swept sideways through the water): grows with
		// the water speed, so the turn settles at once, and stops when the wheel is let go
		const I = this.inertia;
		const yr = aLoc.y;
		const yawTotal = this.yawDrag * ( au + this.turn.u0 );
		const yawRes = Math.max( 0.35 * yawTotal, yawTotal - this.clr * ADDED_SWAY * m * au );
		T.addScaledVector( up, - ( yawRes + I.y * 0.35 * Math.abs( yr ) ) * yr * ( 0.08 + 0.92 * wetD ) );

		// ---- angular damping (appendages, the hull's own resistance to rotation), more when wet
		const wd = 0.25 + wetD;
		_v.set( - aLoc.x * I.x * 1.5, 0, - aLoc.z * I.z * ( 1.5 + 0.12 * au ) ).multiplyScalar( wd ).applyQuaternion( this.quaternion );
		T.add( _v );

		// ---- stabiliser toward the wave surface under the hull (weak in the air: the craft keeps its
		// attitude and noses down a touch)
		let sgx = 0, sgz = 0, sa = 0;
		for ( let i = 0; i < ns; i ++ ) {

			sgx += this.gx[ i ] * this.samples[ i ].area;
			sgz += this.gz[ i ] * this.samples[ i ].area;
			sa += this.samples[ i ].area;

		}

		// (moored in the showroom it rights toward level, so a narrow ski presents upright in a chop)
		const follow = this.airborne ? 0 : this.moored ? 0.3 : 0.85;
		const wn = _n.set( - sgx / sa * follow, 1, - sgz / sa * follow ).normalize();
		if ( this.airborne ) {

			// a slight nose-down tendency in flight
			wn.addScaledVector( fwd, - 0.06 ).normalize();

		}

		if ( ! this._nPrev ) this._nPrev = wn.clone();
		_wo.copy( this._nPrev ).cross( wn ).divideScalar( h );
		if ( _wo.length() > 3 ) _wo.setLength( 3 );
		this._nPrev.copy( wn );
		const tilt = Math.acos( clamp( up.dot( wn ), - 1, 1 ) );
		const air = this.airborne ? 0.18 : 1;
		const wnn = this.wn * ( def.stability || 1 ) * ( this.moored ? 1.5 : 1 );
		const kP = I.x * wnn * wnn * air, kR = I.z * wnn * wnn * air;
		_v.copy( up ).cross( wn );
		const s = _v.length();
		if ( s > 1e-6 ) {

			// split the righting axis into pitch (about side) and roll (about fwd) parts
			_v.divideScalar( s );
			const amt = Math.min( 1, tilt ) * ( 1 + 5 * sstep( tilt, 0.35, 0.9 ) );
			const ax = _v.dot( side ), az = _v.dot( fwd );
			T.addScaledVector( side, ax * kP * amt );
			T.addScaledVector( fwd, az * kR * amt );

		}

		// damping relative to the surface's own rocking
		const dP = 2 * 0.7 * wnn * ( this.airborne ? 0.3 : 1 ), dR = 2 * 0.8 * wnn * ( this.airborne ? 0.3 : 1 );
		_c4.copy( this.angular ).sub( _wo );
		T.addScaledVector( side, - _c4.dot( side ) * I.x * dP );
		T.addScaledVector( fwd, - _c4.dot( fwd ) * I.z * dR );

		// ---- mooring (the showroom / the pits)
		if ( this.moored ) {

			const a = this.mooring.anchor;
			const kk = m * 1.6, c = m * 1.3;
			F.x += ( a.x - this.position.x ) * kk - this.velocity.x * c;
			F.z += ( a.z - this.position.z ) * kk - this.velocity.z * c;
			let dy = this.mooring.heading - this.getYaw();
			dy = Math.atan2( Math.sin( dy ), Math.cos( dy ) );
			T.y += dy * I.y * 4 - this.angular.y * I.y * 3;

		}

		// ---- grounding, piles
		this.contacts( F, T, comW );
		if ( this.extraForce ) this.extraForce( F, T, comW, h );

		// ---- integrate (semi-implicit Euler), added mass when wet
		const fl = _vl.copy( F ).applyQuaternion( invQ );
		fl.x /= m * ( 1 + ( ADDED_SWAY - 1 ) * wetD );
		fl.y /= m * ( 1 + 0.05 * wetD );
		fl.z /= m * ( 1 + 0.08 * wetD );
		this.velocity.addScaledVector( fl.applyQuaternion( this.quaternion ), h );
		const tl = T.applyQuaternion( invQ );
		tl.set( tl.x / ( I.x * ( 1 + 0.5 * wetD ) ), tl.y / ( I.y * ( 1 + 0.3 * wetD ) ), tl.z / ( I.z * ( 1 + 0.2 * wetD ) ) );
		this.angular.addScaledVector( tl.applyQuaternion( this.quaternion ), h );
		comW.addScaledVector( this.velocity, h );
		const w = this.angular;
		const angle = w.length() * h;
		if ( angle > 1e-8 ) {

			_dq.setFromAxisAngle( _v.copy( w ).normalize(), angle );
			this.quaternion.premultiply( _dq ).normalize();

		}

		this.position.copy( comW ).sub( _v.copy( this.com ).applyQuaternion( this.quaternion ) );

	}

	limitSpeed() {

		const v = this.velocity.length();
		if ( v > 110 ) this.velocity.multiplyScalar( 110 / v );
		const w = this.angular.length();
		if ( w > 5 ) this.angular.multiplyScalar( 5 / w );

	}

	isFinite() {

		const ok = ( v ) => Number.isFinite( v.x ) && Number.isFinite( v.y ) && Number.isFinite( v.z );
		return ok( this.position ) && ok( this.velocity ) && ok( this.angular ) && Number.isFinite( this.quaternion.w );

	}

	// never past ~50 degrees of heel or trim (it can't flip)
	limitTilt() {

		const MAX_TILT = 0.85;
		const up = _up.set( 0, 1, 0 ).applyQuaternion( this.quaternion );
		const tilt = Math.acos( clamp( up.y, - 1, 1 ) );
		if ( ! ( tilt > MAX_TILT ) ) return;
		const axis = _v.set( - up.z, 0, up.x );
		const len = axis.length();
		if ( len < 1e-6 ) {

			this.rightBoat();
			return;

		}

		axis.divideScalar( len );
		_dq.setFromAxisAngle( axis, tilt - MAX_TILT );
		const comW = this.toWorld( this.com, _c1 );
		this.quaternion.premultiply( _dq ).normalize();
		const comW2 = this.toWorld( this.com, _c2 );
		this.position.add( _c3.copy( comW ).sub( comW2 ) );
		const w = this.angular.dot( axis );
		if ( w < 0 ) this.angular.addScaledVector( axis, - w );

	}

	contacts( F, T, comW ) {

		const pw = _c1, vp = _c2, f = _c3, r = _c4;
		const m = this.mass;
		this.grounded = 0;
		for ( const lp of this.contactPoints ) {

			this.toWorld( lp, pw );
			const ground = this.terrain.heightAt( pw.x, pw.z );
			const pen = ground - pw.y;
			if ( pen > 0 ) {

				this.grounded ++;
				vp.copy( this.angular ).cross( r.copy( pw ).sub( comW ) ).add( this.velocity );
				const fn = ( pen * 120 - Math.min( vp.y, 0 ) * 9 ) * m;
				f.set( - vp.x * m * 1.6, Math.max( fn, 0 ), - vp.z * m * 1.6 );
				F.add( f );
				T.add( r.copy( pw ).sub( comW ).cross( f ) );

			}

		}

		if ( this.colliders ) {

			const tmp = _c5;
			for ( const lp of this.outline ) {

				this.toWorld( lp, pw );
				tmp.copy( pw );
				tmp.y -= 0.9;
				if ( this.colliders.resolveCapsule( tmp, 0.25, 1.6, 0, true ) ) {

					vp.copy( this.angular ).cross( r.copy( pw ).sub( comW ) ).add( this.velocity );
					f.set( ( tmp.x - pw.x ) * m * 80 - vp.x * m * 2.5, 0, ( tmp.z - pw.z ) * m * 80 - vp.z * m * 2.5 );
					F.add( f );
					T.add( r.copy( pw ).sub( comW ).cross( f ) );

				}

			}

		}

	}

	// ---------------------------------------------------------------- the visual craft

	updateVisual( dt ) {

		const V = this.vis;
		dt = Math.min( Math.max( dt, 0 ), 0.1 );
		if ( dt <= 0 ) return this.composeVisual();
		const u = Number.isFinite( this.forwardSpeed ) ? this.forwardSpeed : 0;
		const a = clamp( ( u - V.uPrev ) / dt, - 12, 12 );
		V.uPrev = u;
		V.acc += ( a - V.acc ) * ( 1 - Math.exp( - dt / 0.3 ) );
		const def = this.def || {};
		const L = this.lines ? this.lines.length : 4;
		const size = clamp( 6 / L, 0.45, 1.3 );
		const au = Math.abs( u );
		const Fn = au / Math.sqrt( GRAV * L );
		const ground = this.airborne ? 0 : 1;
		// bow rise: over the hump (getting on the plane), with the acceleration, a little running trim, trim
		const hump = 5.5 * DEG * Math.exp( - ( ( ( Fn - 0.6 ) / 0.3 ) ** 2 ) ) * sstep( this.throttle, 0.2, 0.8 );
		const trimV = ( 1.6 + 1.6 * this.trim ) * DEG * sstep( Fn, 0.5, 1.2 );
		const pitchT = ( ( clamp( V.acc * 0.7, - 3, 5 ) * DEG ) * size + hump + trimV ) * ground;
		// banking into the turn: the steering x speed, up to the craft's lean
		const lean = ( def.lean || 10 ) * DEG;
		const rollT = clamp( this.steer * au / 14, - 1, 1 ) * lean * ground;
		V.t += dt;
		const t = V.t, idle = ( 1 - 0.85 * sstep( au, 0.3, 5 ) ) * size;
		V.bobP = ( 0.6 * Math.sin( t * 0.9 ) + 0.3 * Math.sin( t * 1.7 + 1.3 ) ) * DEG * idle;
		V.bobR = ( 1.0 * Math.sin( t * 0.7 + 2.1 ) + 0.4 * Math.sin( t * 1.5 + 0.4 ) ) * DEG * idle;
		V.bobH = ( 0.03 * Math.sin( t * 1.1 + 0.7 ) ) * idle;
		const w = def.type === 'boat' ? 3.2 : 5.0, z = 0.7;
		const spring = ( k, target ) => {

			V[ k + 'V' ] += ( w * w * ( target - V[ k ] ) - 2 * z * w * V[ k + 'V' ] ) * dt;
			V[ k ] += V[ k + 'V' ] * dt;

		};
		spring( 'pitch', pitchT );
		spring( 'roll', rollT );
		spring( 'heave', 0.04 * sstep( Fn, 0.6, 1.4 ) * size * ground );
		this.composeVisual();

	}

	composeVisual() {

		const V = this.vis;
		const pitch = V.pitch + V.bobP, roll = V.roll + V.bobR;
		_dq.setFromEuler( _euler.set( - pitch, 0, - roll, 'XYZ' ) );
		this.visualQuaternion.copy( this.quaternion ).multiply( _dq );
		const pivot = _c5.set( 0, 0, this.com ? this.com.z - ( this.lines ? this.lines.length * 0.1 : 0 ) : 0 );
		this.visualPosition.copy( pivot ).applyQuaternion( this.quaternion ).add( this.position );
		this.visualPosition.sub( _c4.copy( pivot ).applyQuaternion( this.visualQuaternion ) );
		this.visualPosition.y += V.heave + V.bobH;
		if ( ! Number.isFinite( this.visualPosition.x + this.visualPosition.y + this.visualPosition.z + this.visualQuaternion.w ) ) {

			this.vis = this._newVis();
			this.visualQuaternion.copy( this.quaternion );
			this.visualPosition.copy( this.position );

		}

	}

	apply() {

		const g = this.model.group;
		this.composeVisual();
		g.position.copy( this.visualPosition );
		g.quaternion.copy( this.visualQuaternion );
		g.updateMatrixWorld( true );
		const L = this.lines ? this.lines.length : 8;
		this.toWorld( _v.set( 0, 0, L * 0.48 ), this.bowWorld );
		this.toWorld( _v.set( 0, 0, - L * 0.46 ), this.sternWorld );

	}

}
