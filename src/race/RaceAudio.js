// Engine sounds for the race craft, synthesised in Web Audio on Water Wars' SoundScape (its context,
// the boat bus, the master limiter), plus the race's own cues (start lights, gates, laps, the finish).
//
// An engine voice: the firing frequency of the engine ( rpm / 60 x cylinders / 2 for a four-stroke) and
// its harmonics from a sawtooth and a half-frequency square (the lumpy firing order), soft-clipped and
// low-passed (the exhaust opens up with load), with a band of noise (intake and exhaust rasp). A jet
// pump adds the hiss of the water and the whine of the impeller; a turbine is a scream of high tones
// and roar. AI voices are placed in 3D (HRTF panners) with distance falloff and a Doppler shift.
//
// The player's voice is unpanned (you are on it); Water Wars' recorded water rush and hull slaps stay.

const KINDS = {
	pwc: { idle: 1700, red: 7800, cyl: 3, lp0: 500, lp1: 4200, sub: 0.35, noise: 0.28, whine: 0.06, vol: 0.5 },
	outboard: { idle: 900, red: 6000, cyl: 6, lp0: 380, lp1: 3000, sub: 0.45, noise: 0.18, whine: 0.0, vol: 0.55 },
	v8: { idle: 800, red: 5800, cyl: 8, lp0: 260, lp1: 2400, sub: 0.7, noise: 0.2, whine: 0.0, vol: 0.6 },
	diesel: { idle: 650, red: 2400, cyl: 6, lp0: 200, lp1: 1300, sub: 0.6, noise: 0.3, whine: 0.0, vol: 0.6 },
	turbine: { idle: 0, red: 0, cyl: 0, lp0: 900, lp1: 6000, sub: 0, noise: 0.6, whine: 0.25, vol: 0.55 },
};

function curve( k = 2.2 ) {

	const n = 1024, c = new Float32Array( n );
	for ( let i = 0; i < n; i ++ ) {

		const x = i / ( n - 1 ) * 2 - 1;
		c[ i ] = Math.tanh( k * x ) / Math.tanh( k );

	}

	return c;

}

let _noise = null;
function noiseBuffer( ctx ) {

	if ( _noise && _noise.sampleRate === ctx.sampleRate ) return _noise;
	const b = ctx.createBuffer( 1, ctx.sampleRate * 2, ctx.sampleRate );
	const d = b.getChannelData( 0 );
	let last = 0;
	for ( let i = 0; i < d.length; i ++ ) {

		// pinkish
		last = last * 0.92 + ( Math.random() * 2 - 1 ) * 0.08;
		d[ i ] = last * 3.2;

	}

	_noise = b;
	return b;

}

class EngineVoice {

	constructor( ctx, out, kind, { positional = false, pitch = 1, cyl = null, samples = null } = {} ) {

		this.ctx = ctx;
		// a recorded engine (the two-stroke loops): played and pitched instead of the oscillators
		this.samples = samples;
		this.k = { ...( KINDS[ kind ] || KINDS.pwc ) };
		if ( cyl ) this.k.cyl = cyl;
		this.kind = kind;
		this.pitch = pitch;
		const k = this.k;
		this.gain = ctx.createGain();
		this.gain.gain.value = 0;
		if ( positional ) {

			this.panner = ctx.createPanner();
			Object.assign( this.panner, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: 10, maxDistance: 2000, rolloffFactor: 1.1 } );
			this.gain.connect( this.panner );
			this.panner.connect( out );

		} else this.gain.connect( out );

		this.lp = ctx.createBiquadFilter();
		this.lp.type = 'lowpass';
		this.lp.frequency.value = k.lp0;
		this.lp.Q.value = 0.9;
		this.shaper = ctx.createWaveShaper();
		this.shaper.curve = curve( kind === 'diesel' ? 3 : 2.2 );
		this.shaper.connect( this.lp );
		// the firing pulses' lope: amplitude modulation at the cam speed (strong at idle, smoothed out under
		// load), between the filter and the output
		this.am = ctx.createGain();
		this.am.gain.value = 1;
		this.lp.connect( this.am );
		this.am.connect( this.gain );
		this.lfo = ctx.createOscillator();
		this.lfo.type = 'sine';
		this.lfo.frequency.value = 8;
		this.lfoDepth = ctx.createGain();
		this.lfoDepth.gain.value = 0;
		this.lfo.connect( this.lfoDepth );
		this.lfoDepth.connect( this.am.gain );
		this.lfo.start();
		const osc = ( type, g ) => {

			const o = ctx.createOscillator();
			o.type = type;
			const og = ctx.createGain();
			og.gain.value = g;
			o.connect( og );
			og.connect( this.shaper );
			o.start();
			return o;

		};

		if ( samples ) {

			// three loops at three engine speeds, each its own gain (the crossfade); no oscillators to drive
			this.layers = samples.map( ( buf ) => {

				const src = ctx.createBufferSource();
				src.buffer = buf;
				src.loop = true;
				const g = ctx.createGain();
				g.gain.value = 0;
				src.connect( g );
				g.connect( this.lp );
				src.start( 0, Math.random() * buf.duration );
				return { src, g };

			} );
			this.lp.Q.value = 0.5;
			const silent = () => ( { frequency: { value: 100, setTargetAtTime() {} }, stop() {} } );
			this.o1 = silent(); this.o2 = silent(); this.o3 = silent();

		} else if ( kind !== 'turbine' ) {

			this.o1 = osc( 'sawtooth', 0.5 );
			this.o2 = osc( 'square', k.sub * 0.5 );
			this.o3 = osc( 'sawtooth', 0.18 ); // a slightly detuned second bank: the beat of a real engine

		} else {

			this.o1 = osc( 'sine', 0.35 );
			this.o2 = osc( 'triangle', 0.2 );
			this.o3 = osc( 'sine', 0.12 );

		}

		// rasp: noise through a band-pass that tracks the rpm
		this.noise = ctx.createBufferSource();
		this.noise.buffer = noiseBuffer( ctx );
		this.noise.loop = true;
		this.bp = ctx.createBiquadFilter();
		this.bp.type = 'bandpass';
		this.bp.Q.value = 1.2;
		this.ng = ctx.createGain();
		this.ng.gain.value = k.noise;
		this.noise.connect( this.bp );
		this.bp.connect( this.ng );
		this.ng.connect( this.gain );
		this.noise.start( 0, Math.random() * 1.5 );
		// jet / turbine whine
		if ( k.whine > 0 ) {

			this.wh = ctx.createOscillator();
			this.wh.type = 'sine';
			this.whg = ctx.createGain();
			this.whg.gain.value = 0;
			this.wh.connect( this.whg );
			this.whg.connect( this.gain );
			this.wh.start();

		}

		// load: a sub-octave under the firing note (the engine working against the water)
		this.sub = ctx.createOscillator();
		this.sub.type = 'sine';
		this.subG = ctx.createGain();
		this.subG.gain.value = 0;
		this.sub.connect( this.subG );
		this.subG.connect( this.gain );
		this.sub.start();
		// the hull drumming on the water: low noise, with the speed, the load and the slams
		this.rum = ctx.createBufferSource();
		this.rum.buffer = noiseBuffer( ctx );
		this.rum.loop = true;
		this.rumLP = ctx.createBiquadFilter();
		this.rumLP.type = 'lowpass';
		this.rumLP.frequency.value = 120;
		this.rumLP.Q.value = 0.7;
		this.rumG = ctx.createGain();
		this.rumG.gain.value = 0;
		this.rum.connect( this.rumLP );
		this.rumLP.connect( this.rumG );
		this.rumG.connect( this.gain );
		this.rum.start( 0, Math.random() * 1.5 );
		this.wander = 0;
		this.dead = false;

	}

	// rpm 0..~1.1 (idle .. rated .. the limiter), load 0..1 (how hard it works), vol 0..1, doppler factor;
	// opts: limiting (the limiter is cutting), airborne, speed (m/s), slam (0..1, a landing)
	set( rpm, load, vol, doppler = 1, opts = {} ) {

		if ( this.dead ) return;
		const { limiting = false, airborne = false, speed = 0, slam = 0 } = opts;
		// a held throttle is never quite still: the hull rides the chop, the pump slips, the rider feathers it
		this.wander = this.wander * 0.97 + ( Math.random() - 0.5 ) * 0.12;
		const t = this.ctx.currentTime;
		const feather = 1 + 0.008 * this.wander + 0.006 * Math.sin( t * 1.7 + this.pitch * 9 ) * load + ( Math.random() - 0.5 ) * 0.003;
		rpm *= feather;
		this._set( rpm, load, vol, doppler );
		const now = t, k = this.k;
		const r = this.kind === 'turbine' ? 0 : k.idle + ( k.red - k.idle ) * rpm;
		// lope: cam speed, deep at idle and off load, nearly gone flat out
		if ( r > 0 ) this.lfo.frequency.setTargetAtTime( Math.max( 3, r / 120 ), now, 0.05 );
		this.lfoDepth.gain.setTargetAtTime( this.kind === 'turbine' ? 0.03 : this.layers ? 0.03 * ( 1 - load ) : 0.04 + 0.26 * ( 1 - load ) * ( 1 - Math.min( 1, rpm ) * 0.6 ), now, 0.08 );
		const f0 = this.o1.frequency.value;
		this.sub.frequency.setTargetAtTime( Math.max( 20, f0 * 0.5 ), now, 0.05 );
		this.subG.gain.setTargetAtTime( vol * k.vol * ( this.kind === 'turbine' ? 0.06 : 0.22 * k.sub ) * ( 0.15 + 0.85 * load ), now, 0.08 );
		// the hull: drumming with speed under load, a thump on a slam; quiet in the air
		this.rumLP.frequency.setTargetAtTime( 80 + Math.min( 30, speed ) * 4, now, 0.1 );
		this.rumG.gain.setTargetAtTime( vol * ( airborne ? 0.02 : Math.min( 0.6, 0.18 * Math.min( 1, speed / 25 ) * ( 0.4 + load ) + slam * 0.9 ) ), now, slam > 0.1 ? 0.01 : 0.12 );
		// air in the pump: the rasp opens up and the whine screams
		this.ng.gain.setTargetAtTime( k.noise * ( this.layers ? 0.35 : 1 ) * ( airborne ? 1.7 : 1 ) * ( 0.7 + 0.5 * load ), now, 0.04 );
		if ( this.whg && airborne ) this.whg.gain.setTargetAtTime( k.whine * 1.8, now, 0.04 );
		// the limiter cutting: the note drops out and the exhaust closes, in stutters
		if ( limiting ) {

			this.gain.gain.setTargetAtTime( vol * k.vol * 0.35, now, 0.008 );
			this.lp.frequency.setTargetAtTime( k.lp0 * 1.5, now, 0.01 );

		}

	}

	_set( rpm, load, vol, doppler = 1 ) {

		if ( this.dead ) return;
		const ctx = this.ctx, k = this.k, now = ctx.currentTime, tc = 0.05;
		const pr = this.pitch * doppler;
		if ( this.layers ) return this._setSamples( rpm, load, vol, pr );
		let f;
		if ( this.kind === 'turbine' ) {

			f = ( 900 + 2600 * rpm ) * pr;
			this.o1.frequency.setTargetAtTime( f, now, tc );
			this.o2.frequency.setTargetAtTime( f * 1.51, now, tc );
			this.o3.frequency.setTargetAtTime( f * 0.5, now, tc );
			this.bp.frequency.setTargetAtTime( 400 + 1600 * rpm, now, tc );

		} else {

			const r = k.idle + ( k.red - k.idle ) * rpm;
			f = r / 60 * k.cyl / 2 * pr;
			this.o1.frequency.setTargetAtTime( f, now, tc );
			this.o2.frequency.setTargetAtTime( f * 0.5, now, tc );
			this.o3.frequency.setTargetAtTime( f * 1.006, now, tc );
			this.bp.frequency.setTargetAtTime( Math.min( 9000, f * 6 ), now, tc );

		}

		this.lp.frequency.setTargetAtTime( k.lp0 + ( k.lp1 - k.lp0 ) * Math.pow( Math.max( rpm * 0.6 + load * 0.4, 0 ), 1.3 ), now, tc );
		if ( this.whg ) {

			this.wh.frequency.setTargetAtTime( ( this.kind === 'turbine' ? 5200 : 2400 ) * ( 0.4 + 0.6 * rpm ) * pr, now, tc );
			this.whg.gain.setTargetAtTime( k.whine * ( 0.3 + 0.7 * rpm ), now, tc );

		}

		this.gain.gain.setTargetAtTime( vol * k.vol * ( 0.35 + 0.65 * Math.max( load, rpm * 0.7 ) ), now, 0.08 );

	}

	// the recorded loops: each pitched by rpm against the rpm it was recorded at, crossfaded (equal power)
	// idle -> held rev -> high rev; the exhaust (low-pass) opens with the load
	_setSamples( rpm, load, vol, pr ) {

		const now = this.ctx.currentTime, k = this.k;
		const ANCHOR = [ 0.12, 0.5, 0.88 ];
		const r = Math.max( 0.05, rpm );
		const sm = ( a, b, x ) => {

			const t = Math.max( 0, Math.min( 1, ( x - a ) / ( b - a ) ) );
			return t * t * ( 3 - 2 * t );

		};

		const up1 = sm( 0.18, 0.4, r ), up2 = sm( 0.62, 0.86, r );
		const w = [ 1 - up1, up1 * ( 1 - up2 ), up2 ].map( ( v ) => Math.sin( v * Math.PI / 2 ) );
		this.layers.forEach( ( L, i ) => {

			const rate = Math.max( 0.45, Math.min( 2.4, ( r / ANCHOR[ i ] ) ** 0.9 * pr ) );
			L.src.playbackRate.setTargetAtTime( rate, now, 0.04 );
			L.g.gain.setTargetAtTime( w[ i ], now, 0.06 );

		} );
		this.o1.frequency.value = ( 1700 + 6100 * r ) / 60 * 1.5;
		this.lp.frequency.setTargetAtTime( 1400 + 9000 * Math.pow( Math.max( 0, r * 0.55 + load * 0.45 ), 1.2 ), now, 0.05 );
		if ( this.whg ) {

			this.wh.frequency.setTargetAtTime( 2400 * ( 0.4 + 0.6 * r ) * pr, now, 0.05 );
			this.whg.gain.setTargetAtTime( k.whine * 0.5 * ( 0.3 + 0.7 * r ), now, 0.05 );

		}

		this.gain.gain.setTargetAtTime( vol * 0.9 * ( 0.45 + 0.55 * Math.max( load, r * 0.75 ) ), now, 0.06 );

	}

	place( x, y, z ) {

		if ( ! this.panner ) return;
		const p = this.panner, now = this.ctx.currentTime;
		if ( p.positionX ) {

			p.positionX.setTargetAtTime( x, now, 0.03 );
			p.positionY.setTargetAtTime( y, now, 0.03 );
			p.positionZ.setTargetAtTime( z, now, 0.03 );

		} else p.setPosition( x, y, z );

	}

	stop() {

		if ( this.dead ) return;
		this.dead = true;
		const now = this.ctx.currentTime;
		this.gain.gain.setTargetAtTime( 0, now, 0.1 );
		setTimeout( () => {

			for ( const o of [ this.o1, this.o2, this.o3, this.noise, this.wh, this.lfo, this.sub, this.rum, ...( this.layers || [] ).map( ( L ) => L.src ) ] ) try {

				if ( o ) o.stop();

			} catch ( e ) { /* already */ }

			this.gain.disconnect();

		}, 600 );

	}

}

export class RaceAudio {

	constructor( soundscape ) {

		this.sc = soundscape;
		this.player = null;
		this.ai = new Map();
		this.volume = 1;

	}

	get ctx() {

		const s = this.sc;
		return s && s.ctx && s.enabled && ! s.muted ? s.ctx : null;

	}

	get out() {

		return this.sc && ( this.sc.busBoat || this.sc.master );

	}

	// the recorded two-stroke loops for the jet skis (public/audio/pwc_*.ogg: tools/audio/build-engine.mjs)
	_loadSamples( ctx ) {

		if ( this._samplesP ) return;
		const base = ( ( import.meta.env && import.meta.env.BASE_URL ) || '/' ) + 'audio/';
		this._samplesP = Promise.all( [ 'pwc_idle', 'pwc_mid', 'pwc_high' ].map( ( n ) => fetch( base + n + '.ogg' ).then( ( r ) => {

			if ( ! r.ok ) throw new Error( n + ' ' + r.status );
			return r.arrayBuffer();

		} ).then( ( a ) => ctx.decodeAudioData( a ) ) ) ).then( ( bufs ) => {

			this.twoStroke = bufs;
			// swap the voices already playing over to the recording
			if ( this._playerSound ) this.setPlayer( this._playerSound );
			for ( const v of this.ai.values() ) v.stop();
			this.ai.clear();

		} ).catch( ( e ) => console.warn( 'two-stroke samples', e ) );

	}

	_voice( ctx, sound, opts ) {

		const kind = sound.kind || 'pwc';
		const samples = kind === 'pwc' && this.twoStroke ? this.twoStroke : null;
		return new EngineVoice( ctx, this.out, kind, { ...opts, cyl: sound.cyl, samples } );

	}

	setPlayer( sound ) {

		const ctx = this.ctx;
		if ( this.player ) this.player.stop();
		this.player = null;
		this._playerSound = sound;
		if ( ctx && sound ) this.player = this._voice( ctx, sound, { pitch: sound.pitch || 1 } );

	}

	setAI( racers ) {

		for ( const v of this.ai.values() ) v.stop();
		this.ai.clear();
		this._aiList = racers;

	}

	// per frame: the player's engine, the AI's (positional), the listener
	update( dt, { player, racers, camera, active } ) {

		const ctx = this.ctx;
		if ( ! ctx ) return;
		this._loadSamples( ctx );
		if ( ! this.player && this._playerSound ) this.setPlayer( this._playerSound );
		if ( this.player ) {

			if ( player && active ) this.player.set( player.rpm, player.load ?? Math.abs( player.throttle ), this.volume, 1, { limiting: player.limiting, airborne: player.airborne, speed: Math.abs( player.forwardSpeed || 0 ), slam: player.slam || 0 } );
			else this.player.set( 0, 0, 0 );

		}

		// AI voices: create lazily, nearest first (the field is never more than seven)
		if ( racers ) for ( const r of racers ) {

			if ( ! r.active || r.isPlayer ) continue;
			let v = this.ai.get( r );
			if ( ! v ) {

				const snd = r.def.sound || {};
				v = this._voice( ctx, snd, { positional: true, pitch: ( snd.pitch || 1 ) * ( 0.96 + 0.08 * ( r.index % 3 ) / 2 ) } );
				this.ai.set( r, v );

			}

			// Doppler: the closing speed along the line of sight
			const dx = r.pos.x - camera.position.x, dy = r.y - camera.position.y, dz = r.pos.z - camera.position.z;
			const d = Math.hypot( dx, dy, dz ) || 1;
			const vr = ( r.vel.x * dx + r.vel.z * dz ) / d - ( ( player && player.velocity ) ? ( player.velocity.x * dx + player.velocity.z * dz ) / d : 0 );
			const dop = Math.max( 0.8, Math.min( 1.25, 343 / ( 343 + vr ) ) );
			v.place( r.pos.x, r.y + 0.6, r.pos.z );
			v.set( r.rpm, r.airborne ? 0.1 : Math.max( 0, r.throttle ) * ( 0.5 + 0.5 * Math.min( 1, r.u / 20 ) ), active ? this.volume * 0.9 : 0, dop, { airborne: r.airborne, speed: r.u, limiting: r.rpm > 1.06 } );

		}

		// the listener rides the camera (SoundScape positions it too; keep in step during the race)
		const L = ctx.listener;
		const p = camera.position;
		if ( L.positionX ) {

			L.positionX.value = p.x; L.positionY.value = p.y; L.positionZ.value = p.z;

		}

	}

	stopAll() {

		for ( const v of this.ai.values() ) v.stop();
		this.ai.clear();

	}

	// ---- cues (short synthesised tones through the master)
	beep( freq = 660, dur = 0.18, vol = 0.25, type = 'square' ) {

		const ctx = this.ctx;
		if ( ! ctx ) return;
		const o = ctx.createOscillator(), g = ctx.createGain();
		o.type = type;
		o.frequency.value = freq;
		const now = ctx.currentTime;
		g.gain.setValueAtTime( 0, now );
		g.gain.linearRampToValueAtTime( vol, now + 0.01 );
		g.gain.setTargetAtTime( 0, now + dur * 0.7, dur * 0.25 );
		o.connect( g );
		g.connect( this.sc.fxNear || this.sc.master );
		o.start( now );
		o.stop( now + dur + 0.3 );

	}

	countdown( n ) {

		this.beep( n > 0 ? 520 : 1040, n > 0 ? 0.22 : 0.6, 0.22 );

	}

	gate() {

		this.beep( 1320, 0.07, 0.08, 'sine' );
		setTimeout( () => this.beep( 1760, 0.09, 0.07, 'sine' ), 60 );

	}

	miss() {

		this.beep( 220, 0.25, 0.14, 'sawtooth' );

	}

	lap() {

		[ 880, 1100, 1320 ].forEach( ( f, i ) => setTimeout( () => this.beep( f, 0.12, 0.12, 'triangle' ), i * 90 ) );

	}

	finish( win ) {

		const seq = win ? [ 784, 988, 1175, 1568 ] : [ 660, 784, 880 ];
		seq.forEach( ( f, i ) => setTimeout( () => this.beep( f, 0.22, 0.14, 'triangle' ), i * 140 ) );

	}

}
