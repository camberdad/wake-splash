// The race's sound: the craft's engines (src/race/EngineSound.js: a recorded engine per family played as
// grains under synthesised layers, driven by the physics, and the turbo's whistle and blow-off valve) on
// Water Wars' SoundScape (its context, the boat bus, the master limiter), plus the race's own cues (start
// lights, gates, laps, the finish). AI voices are placed in 3D (HRTF panners) with distance falloff and a
// Doppler shift; the player's voice is unpanned (you are on it). Water Wars' water rush and hull slaps stay.

import { EngineVoice, PROFILES, ENGINE_SETS, AUDIO_BASE } from './EngineSound.js';

export class RaceAudio {

	constructor( soundscape ) {

		this.sc = soundscape;
		this.player = null;
		this.ai = new Map();
		this.volume = 1;
		this.banks = {}; // engine set -> its three AudioBuffers
		this._aiTurbo = new Map();

	}

	get ctx() {

		const s = this.sc;
		return s && s.ctx && s.enabled && ! s.muted ? s.ctx : null;

	}

	get out() {

		return this.sc && ( this.sc.busBoat || this.sc.master );

	}

	// the recorded engines (public/audio/eng_<set>_<n>.ogg: tools/audio/build-engine.mjs), the player's
	// first; a voice plays its synthesised layers until its recording arrives
	_loadBanks( ctx ) {

		if ( this._banksP ) return;
		const first = this._playerSound && ( PROFILES[ this._playerSound.kind ] || PROFILES.ski2s ).set;
		const order = [ first, ...ENGINE_SETS.filter( ( k ) => k !== first ) ].filter( Boolean );
		const one = ( set ) => Promise.all( [ 0, 1, 2 ].map( ( n ) => fetch( `${ AUDIO_BASE }eng_${ set }_${ n }.ogg` ).then( ( r ) => {

			if ( ! r.ok ) throw new Error( `eng_${ set }_${ n } ${ r.status }` );
			return r.arrayBuffer();

		} ).then( ( a ) => ctx.decodeAudioData( a ) ) ) ).then( ( bufs ) => {

			this.banks[ set ] = bufs;
			// hand it to the voices already playing that engine
			for ( const v of [ this.player, ...this.ai.values() ] ) if ( v && ! v.bank && v.p.set === set ) v.setBank( bufs );

		} ).catch( ( e ) => console.warn( 'engine samples', set, e ) );
		this._banksP = order.reduce( ( p, set ) => p.then( () => one( set ) ), Promise.resolve() );

	}

	_voice( ctx, sound, opts ) {

		const prof = PROFILES[ sound.kind ] || PROFILES.ski2s;
		return new EngineVoice( ctx, this.out, prof, { ...opts, cyl: sound.cyl, bank: this.banks[ prof.set ] || null } );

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
		this._aiTurbo.clear();
		this._aiList = racers;

	}

	// per frame: the player's engine, the AI's (positional), the listener
	update( dt, { player, racers, camera, active } ) {

		const ctx = this.ctx;
		if ( ! ctx ) return;
		this._loadBanks( ctx );
		if ( ! this.player && this._playerSound ) this.setPlayer( this._playerSound );
		if ( this.player ) {

			if ( player && active ) {

				const st = player.stats || {};
				const u = Math.abs( player.forwardSpeed || 0 );
				this.player.set( player.rpm, player.load ?? Math.abs( player.throttle ), this.volume, 1, {
					limiting: player.limiting, airborne: player.airborne, speed: u, speedK: st.topMph ? Math.min( 1, u / ( st.topMph / 2.237 ) ) : 0.5,
					slam: player.slam || 0, bite: player.bite ?? 1, throttle: Math.max( 0, player.throttle || 0 ),
					turbo: player.turbo || 0, turboLv: ( st.turbo && st.turbo.lv ) || 0, bov: player.bovCount || 0, bovAmt: player.bovAmt || 0,
				} );

			}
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
			// an AI's turbo: boost after the lag, dumped (the blow-off valve) when it lifts
			const tlv = ( r.stats && r.stats.turbo && r.stats.turbo.lv ) || 0;
			let T = null;
			if ( tlv > 0 ) {

				T = this._aiTurbo.get( r ) || { b: 0, armed: false, n: 0, amt: 0 };
				this._aiTurbo.set( r, T );
				const thr = Math.max( 0, r.throttle );
				const want = thr * Math.min( 1, Math.max( 0, ( r.rpm - 0.3 ) / 0.55 ) );
				T.b += ( want - T.b ) * ( 1 - Math.exp( - dt / ( want > T.b ? r.stats.turbo.lag : 0.14 ) ) );
				if ( thr > 0.6 && T.b > 0.22 ) T.armed = true;
				if ( T.armed && thr < 0.3 ) {

					T.armed = false; T.amt = T.b; T.n ++;

				}

			}

			const vTop = r.stats && r.stats.topMph ? r.stats.topMph / 2.237 : 30;
			v.set( r.rpm, r.airborne ? 0.1 : Math.max( 0, r.throttle ) * ( 0.5 + 0.5 * Math.min( 1, r.u / 20 ) ), active ? this.volume * 0.9 : 0, dop, {
				airborne: r.airborne, speed: r.u, speedK: Math.min( 1, r.u / vTop ), limiting: r.rpm > 1.06, throttle: Math.max( 0, r.throttle ),
				turbo: T ? T.b : 0, turboLv: tlv, bov: T ? T.n : 0, bovAmt: T ? T.amt : 0,
			} );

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
